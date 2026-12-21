import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { randomBytes } from 'crypto';
import config from 'src/app/config';
import { Order, OrderDocument } from './entities/order.entity';
import { CheckoutDto, SHIPPING_OPTIONS } from './dto/checkout.dto';
import { Product, ProductDocument } from '../product/entities/product.entity';
import {
  MarketplaceListing,
  MarketplaceListingDocument,
} from '../marketplace/entities/marketplace-listing.entity';
import { User, UserDocument } from '../user/entities/user.entity';
import { CouponService } from '../coupon/coupon.service';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Platform commission on supplier sales, e.g. PLATFORM_FEE_PERCENT=5. Default 0. */
const platformFeePercent = () => {
  const v = Number(process.env.PLATFORM_FEE_PERCENT);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

const STATUS_LABEL: Record<string, string> = {
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
const PAYMENT_LABEL: Record<string, string> = {
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
};

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);
  private readonly stripe: Stripe | null;

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private readonly productModel: Model<ProductDocument>,
    @InjectModel(MarketplaceListing.name)
    private readonly listingModel: Model<MarketplaceListingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly couponService: CouponService,
  ) {
    this.stripe = config.stripe?.secretKey ? new Stripe(config.stripe.secretKey) : null;
  }

  // ---------------------------------------------------------------- buyer

  /**
   * Turn the cart into orders (one per supplier) and a single Stripe Checkout
   * payment. Prices, stock and delivery cost are read from the database.
   */
  async checkout(buyerId: string, dto: CheckoutDto) {
    if (!this.stripe) throw new HttpException('Payments are not configured', 500);

    const buyer = await this.userModel.findById(buyerId).select('email fullName').lean();
    if (!buyer) throw new HttpException('User not found', 404);

    // Merge duplicate lines.
    const qtyById = new Map<string, number>();
    for (const item of dto.items) qtyById.set(item.id, (qtyById.get(item.id) || 0) + item.quantity);
    const ids = [...qtyById.keys()].map((id) => new Types.ObjectId(id));

    const [products, listings] = await Promise.all([
      this.productModel.find({ _id: { $in: ids }, status: 'active' }).lean(),
      this.listingModel
        .find({ _id: { $in: ids }, status: 'approved', isPublished: true, isAvailable: { $ne: false } })
        .lean(),
    ]);

    type Line = {
      itemId: Types.ObjectId;
      source: 'product' | 'listing';
      supplier: string;
      title: string;
      image?: string;
      unitPrice: number;
      quantity: number;
    };
    const lines: Line[] = [];
    for (const [id, quantity] of qtyById) {
      const p: any = products.find((x: any) => String(x._id) === id);
      if (p) {
        if (typeof p.quantity === 'number' && p.quantity < quantity) {
          throw new HttpException(
            `Only ${p.quantity} of "${p.productName}" left in stock`,
            HttpStatus.BAD_REQUEST,
          );
        }
        lines.push({
          itemId: p._id,
          source: 'product',
          supplier: String(p.supplierId),
          title: p.productName,
          image: p.photo?.[0],
          unitPrice: Number(p.price) || 0,
          quantity,
        });
        continue;
      }
      const l: any = listings.find((x: any) => String(x._id) === id);
      if (l) {
        if (!(Number(l.price) > 0)) {
          throw new HttpException(`"${l.title}" is price on request — contact the seller`, 400);
        }
        lines.push({
          itemId: l._id,
          source: 'listing',
          supplier: String(l.sellerUserId),
          title: l.title,
          image: l.photos?.[0],
          unitPrice: Number(l.price),
          quantity,
        });
        continue;
      }
      throw new HttpException(
        'An item in your cart is no longer available. Please remove it and try again.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const subtotal = round2(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
    const shipping = SHIPPING_OPTIONS[dto.shippingOption];
    const shippingCost = shipping.price;

    let discount = 0;
    let couponCode: string | undefined;
    if (dto.couponCode?.trim()) {
      const result: any = await this.couponService.validateCoupon({
        couponCode: dto.couponCode,
        productAmount: subtotal,
        deliveryFee: shippingCost,
      } as any);
      discount = round2(Math.min(subtotal + shippingCost, Number(result?.totalDiscount) || 0));
      couponCode = String(result?.couponCode || dto.couponCode).trim().toUpperCase();
    }
    const grandTotal = round2(subtotal + shippingCost - discount);
    if (grandTotal <= 0) throw new HttpException('Order total must be more than £0', 400);

    // Split into one order per supplier; shipping & discount shared by value.
    const groupId = `CHK-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const suppliers = [...new Set(lines.map((l) => l.supplier))];
    const feePct = platformFeePercent();
    let shippingLeft = shippingCost;
    let discountLeft = discount;
    const orderDocs = suppliers.map((supplier, idx) => {
      const own = lines.filter((l) => l.supplier === supplier);
      const sub = round2(own.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
      const last = idx === suppliers.length - 1;
      const share = subtotal > 0 ? sub / subtotal : 1 / suppliers.length;
      const ship = last ? round2(shippingLeft) : round2(shippingCost * share);
      const disc = last ? round2(discountLeft) : round2(discount * share);
      shippingLeft -= ship;
      discountLeft -= disc;
      const total = round2(sub + ship - disc);
      return {
        orderNumber: `ORD-${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}${idx}`,
        checkoutGroupId: groupId,
        buyer: new Types.ObjectId(buyerId),
        supplier: new Types.ObjectId(supplier),
        items: own.map(({ supplier: _s, ...rest }) => rest),
        subtotal: sub,
        shippingCost: ship,
        discount: disc,
        total,
        platformFee: round2((total * feePct) / 100),
        currency: 'GBP',
        couponCode,
        shippingOption: dto.shippingOption,
        shippingName: dto.fullName.trim(),
        shippingAddress: dto.address?.trim(),
        paymentStatus: 'pending',
        fulfillmentStatus: 'processing',
      };
    });

    const baseUrl = config.frontendUrl.replace(/\/+$/, '');
    let stripeCouponId: string | undefined;
    if (discount > 0) {
      const c = await this.stripe.coupons.create({
        amount_off: Math.round(discount * 100),
        currency: 'gbp',
        duration: 'once',
        name: couponCode ? `Coupon ${couponCode}` : 'Discount',
        max_redemptions: 1,
      });
      stripeCouponId = c.id;
    }

    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: (buyer as any).email,
      success_url: `${baseUrl}/cart?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/cart?checkout=cancelled`,
      metadata: { paymentType: 'order', checkoutGroupId: groupId, userId: buyerId },
      payment_intent_data: { metadata: { paymentType: 'order', checkoutGroupId: groupId } },
      ...(stripeCouponId ? { discounts: [{ coupon: stripeCouponId }] } : {}),
      line_items: [
        ...lines.map((l) => ({
          quantity: l.quantity,
          price_data: {
            currency: 'gbp',
            unit_amount: Math.round(l.unitPrice * 100),
            product_data: { name: l.title, ...(l.image ? { images: [l.image] } : {}) },
          },
        })),
        ...(shippingCost > 0
          ? [{
              quantity: 1,
              price_data: {
                currency: 'gbp',
                unit_amount: Math.round(shippingCost * 100),
                product_data: { name: shipping.label },
              },
            }]
          : []),
      ],
    });
    if (!session.url) throw new HttpException('Could not start payment', 500);

    await this.orderModel.insertMany(
      orderDocs.map((o) => ({ ...o, stripeCheckoutSessionId: session.id })),
    );

    return {
      checkoutUrl: session.url,
      checkoutGroupId: groupId,
      subtotal,
      shippingCost,
      discount,
      total: grandTotal,
      orderCount: orderDocs.length,
    };
  }

  /** The buyer's own orders, newest first. */
  async getMyOrders(buyerId: string) {
    const orders = await this.orderModel
      .find({ buyer: buyerId, paymentStatus: { $ne: 'pending' } })
      .populate('supplier', 'fullName')
      .sort({ createdAt: -1 })
      .lean();
    return orders;
  }

  // ------------------------------------------------------------- webhook

  /** Stripe confirmed payment: mark orders paid and take items out of stock. */
  async markGroupPaid(groupId: string, paymentIntentId?: string) {
    const orders = await this.orderModel.find({ checkoutGroupId: groupId });
    let newlyPaid = 0;
    for (const order of orders) {
      if (order.paymentStatus === 'paid') continue;
      newlyPaid += 1;
      order.paymentStatus = 'paid';
      order.paidAt = new Date();
      if (paymentIntentId) order.stripePaymentIntentId = paymentIntentId;
      await order.save();
      for (const line of order.items) {
        if (line.source === 'product') {
          await this.productModel.updateOne(
            { _id: line.itemId, quantity: { $gte: line.quantity } },
            { $inc: { quantity: -line.quantity } },
          );
        }
      }
    }
    // Count the coupon once per checkout, and only the first time it is paid.
    const coupon = orders.find((o) => o.couponCode)?.couponCode;
    if (coupon && newlyPaid > 0) await this.couponService.recordUsage(coupon);
    return newlyPaid;
  }

  /** Checkout abandoned or payment failed. */
  async markGroupFailed(groupId: string) {
    await this.orderModel.updateMany(
      { checkoutGroupId: groupId, paymentStatus: 'pending' },
      { paymentStatus: 'failed', fulfillmentStatus: 'cancelled' },
    );
  }

  // ------------------------------------------------------------ supplier

  /** Paid orders for this supplier, shaped for the supplier dashboard. */
  async getSupplierOrders(supplierId: string) {
    const orders = await this.orderModel
      .find({ supplier: supplierId, paymentStatus: { $in: ['paid', 'refunded'] } })
      .populate('buyer', 'fullName email')
      .sort({ createdAt: -1 })
      .lean();
    return orders.map((o: any) => ({
      id: String(o._id),
      orderNumber: o.orderNumber,
      customerName: o.shippingName || o.buyer?.fullName || 'Customer',
      customerEmail: o.buyer?.email || '',
      itemsCount: (o.items || []).reduce((s: number, i: any) => s + i.quantity, 0),
      items: o.items,
      totalAmount: o.total,
      paymentStatus: PAYMENT_LABEL[o.paymentStatus] || o.paymentStatus,
      fulfillmentStatus: STATUS_LABEL[o.fulfillmentStatus] || o.fulfillmentStatus,
      shippingOption: SHIPPING_OPTIONS[o.shippingOption]?.label || o.shippingOption,
      shippingAddress: o.shippingAddress || '',
      orderDate: o.paidAt || o.createdAt,
    }));
  }

  async updateSupplierOrderStatus(supplierId: string, orderId: string, status: string) {
    if (!Types.ObjectId.isValid(orderId)) throw new HttpException('Order not found', 404);
    const order = await this.orderModel.findOne({ _id: orderId, supplier: supplierId });
    if (!order) throw new HttpException('Order not found', 404);
    if (order.paymentStatus !== 'paid') {
      throw new HttpException('Only paid orders can be updated', 400);
    }
    if (['delivered', 'cancelled'].includes(order.fulfillmentStatus)) {
      throw new HttpException(`This order is already ${order.fulfillmentStatus}`, 400);
    }
    order.fulfillmentStatus = status;
    await order.save();
    return (await this.getSupplierOrders(supplierId)).find((o) => o.id === orderId);
  }

  /** One payout line per paid order. */
  async getSupplierPayments(supplierId: string) {
    const orders = await this.orderModel
      .find({ supplier: supplierId, paymentStatus: { $in: ['paid', 'refunded'] } })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean();
    return orders.map((o: any) => ({
      id: String(o._id),
      transactionId: o.stripePaymentIntentId || o.stripeCheckoutSessionId || '—',
      orderNumber: o.orderNumber,
      amount: o.total,
      fee: o.platformFee || 0,
      netPayout: round2(o.total - (o.platformFee || 0)),
      method: 'Card (Stripe)',
      status:
        o.paymentStatus === 'refunded'
          ? 'Failed'
          : o.fulfillmentStatus === 'cancelled'
            ? 'Failed'
            : o.fulfillmentStatus === 'delivered'
              ? 'Completed'
              : 'Pending',
      date: o.paidAt || o.createdAt,
    }));
  }

  /** Headline numbers + monthly revenue for the last 12 months. */
  async getSupplierOverview(supplierId: string) {
    const sid = new Types.ObjectId(supplierId);
    const [paid, productCount, listingCount] = await Promise.all([
      this.orderModel.find({ supplier: sid, paymentStatus: 'paid' }).lean(),
      this.productModel.countDocuments({ supplierId: sid }),
      this.listingModel.countDocuments({ sellerUserId: sid, status: { $ne: 'deleted' } }),
    ]);
    const live = paid.filter((o: any) => o.fulfillmentStatus !== 'cancelled');
    const totalRevenue = round2(live.reduce((s: number, o: any) => s + o.total - (o.platformFee || 0), 0));
    const pendingDeliveries = live.filter((o: any) =>
      ['processing', 'shipped'].includes(o.fulfillmentStatus),
    ).length;

    const now = new Date();
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return {
        key: `${d.getFullYear()}-${d.getMonth()}`,
        month: d.toLocaleString('en-GB', { month: 'short' }),
        revenue: 0,
        orders: 0,
      };
    });
    for (const o of live as any[]) {
      const d = new Date(o.paidAt || o.createdAt);
      const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
      if (m) {
        m.revenue = round2(m.revenue + o.total - (o.platformFee || 0));
        m.orders += 1;
      }
    }

    return {
      totalRevenue,
      totalOrders: live.length,
      totalProducts: productCount + listingCount,
      pendingDeliveries,
      monthly: months.map(({ key: _k, ...m }) => m),
    };
  }
}
