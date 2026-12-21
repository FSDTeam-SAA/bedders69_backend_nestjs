import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument, Types } from 'mongoose';

export type OrderDocument = HydratedDocument<Order>;

export const ORDER_PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
export const ORDER_FULFILLMENT_STATUSES = [
  'processing',
  'shipped',
  'delivered',
  'cancelled',
] as const;

@Schema({ _id: false })
export class OrderLine {
  /** Product (supplier catalogue) or marketplace listing id. */
  @Prop({ type: mongoose.Schema.Types.ObjectId, required: true })
  itemId!: Types.ObjectId;

  @Prop({ type: String, enum: ['product', 'listing'], required: true })
  source!: 'product' | 'listing';

  @Prop({ required: true })
  title!: string;

  @Prop()
  image?: string;

  /** Unit price in GBP at the moment of purchase. */
  @Prop({ required: true, min: 0 })
  unitPrice!: number;

  @Prop({ required: true, min: 1 })
  quantity!: number;
}
const OrderLineSchema = SchemaFactory.createForClass(OrderLine);

/**
 * One order per supplier. A cart with items from several suppliers creates
 * several orders sharing one checkoutGroupId and one Stripe payment.
 */
@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true, unique: true })
  orderNumber!: string;

  @Prop({ required: true, index: true })
  checkoutGroupId!: string;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true })
  buyer!: Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true })
  supplier!: Types.ObjectId;

  @Prop({ type: [OrderLineSchema], default: [] })
  items!: OrderLine[];

  @Prop({ required: true, min: 0 })
  subtotal!: number;

  @Prop({ default: 0 })
  shippingCost!: number;

  @Prop({ default: 0 })
  discount!: number;

  @Prop({ required: true, min: 0 })
  total!: number;

  /** Platform commission taken from this order (GBP). */
  @Prop({ default: 0 })
  platformFee!: number;

  @Prop({ default: 'GBP' })
  currency!: string;

  @Prop()
  couponCode?: string;

  @Prop({ required: true })
  shippingOption!: string;

  @Prop({ required: true })
  shippingName!: string;

  @Prop()
  shippingAddress?: string;

  @Prop({ type: String, enum: ORDER_PAYMENT_STATUSES, default: 'pending', index: true })
  paymentStatus!: string;

  @Prop({ type: String, enum: ORDER_FULFILLMENT_STATUSES, default: 'processing' })
  fulfillmentStatus!: string;

  @Prop()
  stripeCheckoutSessionId?: string;

  @Prop()
  stripePaymentIntentId?: string;

  @Prop()
  paidAt?: Date;
}

export const OrderSchema = SchemaFactory.createForClass(Order);
