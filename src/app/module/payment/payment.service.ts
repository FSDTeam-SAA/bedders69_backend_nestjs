import { HttpException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Payment, PaymentDocument } from './entities/payment.entity';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../user/entities/user.entity';
import {
  Subscribe,
  SubscribeDocument,
} from '../subscribe/entities/subscribe.entity';
import { Package, PackageDocument } from '../package/entities/package.entity';
import {
  MembershipPlan,
  MembershipPlanDocument,
} from '../membership-plan/entities/membership-plan.entity';
import { CouponService } from '../coupon/coupon.service';
import { CouponAppliesTo } from '../coupon/entities/coupon.entity';
import Stripe from 'stripe';
import config from 'src/app/config';
import { IFilterParams } from 'src/app/helpers/pick';
import paginationHelper, { IOptions } from 'src/app/helpers/pagenation';
import {
  findActiveMembership,
  stripeIntervalFor,
} from 'src/app/helpers/membership';

@Injectable()
export class PaymentService {
  private readonly stripe?: Stripe;

  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Subscribe.name)
    private readonly subscribeModel: Model<SubscribeDocument>,
    @InjectModel(Package.name)
    private readonly packageModel: Model<PackageDocument>,
    @InjectModel(MembershipPlan.name)
    private readonly membershipPlanModel: Model<MembershipPlanDocument>,
    private readonly couponService: CouponService,
  ) {
    if (config.stripe.secretKey) {
      this.stripe = new Stripe(config.stripe.secretKey);
    }
  }

  private getStripeClient() {
    if (!this.stripe) {
      throw new HttpException('Stripe is not configured', 500);
    }

    return this.stripe;
  }

  async paySubscribe(userId: string, subscribeId: string) {
    const stripe = this.getStripeClient();

    // 1. Validate user
    const user = await this.userModel.findById(userId);
    if (!user) throw new HttpException('User not found', 404);

    // 2. Validate plan
    const plan = await this.subscribeModel.findById(subscribeId);
    if (!plan) throw new HttpException('Subscription plan not found', 404);

    // 3. Block if already completed
    const existingCompleted = await this.paymentModel.findOne({
      user: user._id,
      subscribe: plan._id,
      status: 'completed',
    });
    if (existingCompleted) {
      throw new HttpException('You already have this subscription', 400);
    }

    // 4. Reuse pending PaymentIntent if still usable
    const existingPending = await this.paymentModel.findOne({
      user: user._id,
      subscribe: plan._id,
      status: 'pending',
    });

    if (existingPending?.stripePaymentIntentId) {
      const existingPI = await stripe.paymentIntents.retrieve(
        existingPending.stripePaymentIntentId,
      );
      if (
        existingPI.status !== 'succeeded' &&
        existingPI.status !== 'canceled'
      ) {
        return {
          clientSecret: existingPI.client_secret,
          paymentIntentId: existingPI.id,
          amount: plan.price,
        };
      }
    }

    // 5. Create new PaymentIntent
    const amountInCents = Math.round(plan.price * 100);
    const expiryDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: 'gbp',
      payment_method_types: ['card'],
      receipt_email: user.email,
      metadata: {
        userId: user._id.toString(),
        subscribeId: plan._id.toString(),
        paymentType: 'subscription',
        price: plan.price.toString(),
      },
    });

    // 6. Save / update payment record in DB
    if (existingPending) {
      existingPending.stripePaymentIntentId = paymentIntent.id;
      existingPending.amount = plan.price;
      existingPending.expiryDate = expiryDate;
      await existingPending.save();
    } else {
      await this.paymentModel.create({
        user: user._id,
        subscribe: plan._id,
        stripePaymentIntentId: paymentIntent.id,
        amount: plan.price,
        paymentType: 'subscription',
        status: 'pending',
        expiryDate,
      });
    }

    return {
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: plan.price,
    };
  }

  async getAllPayment(params: IFilterParams, options: IOptions) {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper(options);

    const userSearchAbleFields = ['paymentType', 'status'];

    const { searchTerm, ...filterData } = params;

    const whereConditions: Record<string, unknown> = {};
    const orConditions: Record<string, unknown>[] = [];

    if (searchTerm) {
      orConditions.push(
        ...userSearchAbleFields.map((field) => ({
          [field]: { $regex: searchTerm, $options: 'i' },
        })),
      );
    }

    let userIds: Types.ObjectId[] = [];
    if (searchTerm) {
      const users = await this.userModel
        .find({
          $or: [
            { fullName: { $regex: searchTerm, $options: 'i' } },
            { email: { $regex: searchTerm, $options: 'i' } },
          ],
        })
        .select('_id');

      userIds = users.map((user) => user._id);
    }

    if (userIds.length > 0) {
      orConditions.push({ user: { $in: userIds } });
    }

    if (orConditions.length > 0) {
      whereConditions.$or = orConditions;
    }

    if (Object.keys(filterData).length) {
      whereConditions.$and = Object.entries(filterData).map(([key, value]) => ({
        [key]: value,
      }));
    }

    const total = await this.paymentModel.countDocuments(whereConditions);

    const users = await this.paymentModel
      .find(whereConditions)
      .skip(skip)
      .limit(limit)
      .sort({ [sortBy]: sortOrder })
      .populate('user')
      .populate('subscribe');

    return {
      meta: {
        page,
        limit,
        total,
      },
      data: users,
    };
  }

  async getSinglePayment(id: string) {
    const payment = await this.paymentModel
      .findById(id)
      .populate('user')
      .populate('subscribe')
      .populate('package');

    if (!payment) {
      throw new HttpException('Payment not found', 404);
    }

    return payment;
  }

  async createPackageCheckout(userId: string, packageId: string) {
    const stripe = this.getStripeClient();

    const user = await this.userModel.findById(userId);
    if (!user) throw new HttpException('User not found', 404);

    const pkg = await this.packageModel.findById(packageId);
    if (!pkg) throw new HttpException('Package not found', 404);
    if (!pkg.isActive) {
      throw new HttpException('This package is no longer available', 400);
    }

    const existingCompleted = await this.paymentModel.findOne({
      user: user._id,
      package: pkg._id,
      status: 'completed',
    });
    if (existingCompleted) {
      throw new HttpException('You have already purchased this package', 400);
    }

    const existingPending = await this.paymentModel.findOne({
      user: user._id,
      package: pkg._id,
      status: 'pending',
    });

    if (existingPending?.stripePaymentIntentId) {
      const existingPI = await stripe.paymentIntents.retrieve(
        existingPending.stripePaymentIntentId,
      );
      if (
        existingPI.status !== 'succeeded' &&
        existingPI.status !== 'canceled'
      ) {
        return {
          clientSecret: existingPI.client_secret,
          paymentIntentId: existingPI.id,
          amount: pkg.price,
          packageId: pkg._id,
        };
      }
    }

    const amountInCents = Math.round(pkg.price * 100);
    const expiryDate = new Date(
      Date.now() + (pkg.durationDays || 30) * 24 * 60 * 60 * 1000,
    );

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: 'gbp',
      payment_method_types: ['card'],
      receipt_email: user.email,
      metadata: {
        userId: user._id.toString(),
        packageId: pkg._id.toString(),
        paymentType: pkg.type,
        price: pkg.price.toString(),
      },
    });

    if (existingPending) {
      existingPending.stripePaymentIntentId = paymentIntent.id;
      existingPending.amount = pkg.price;
      existingPending.expiryDate = expiryDate;
      await existingPending.save();
    } else {
      await this.paymentModel.create({
        user: user._id,
        package: pkg._id,
        stripePaymentIntentId: paymentIntent.id,
        amount: pkg.price,
        paymentType: pkg.type,
        status: 'pending',
        expiryDate,
      });
    }

    return {
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: pkg.price,
      packageId: pkg._id,
    };
  }

  async createMembershipCheckout(userId: string, membershipPlanId: string, couponCode?: string) {
    const stripe = this.getStripeClient();
    const [user, plan] = await Promise.all([
      this.userModel.findById(userId),
      this.membershipPlanModel.findById(membershipPlanId),
    ]);
    if (!user) throw new HttpException('User not found', 404);
    if (!plan) throw new HttpException('Membership plan not found', 404);
    if (plan.price <= 0) throw new HttpException('Free plans do not require checkout', 400);

    const current = await findActiveMembership(this.paymentModel, user._id);
    if (current && current.planId === plan._id.toString()) {
      throw new HttpException('You already have this membership plan', 400);
    }

    let finalPrice = plan.price;
    let discountAmount = 0;
    let appliedCoupon: any = null;

    if (couponCode && couponCode.trim()) {
      appliedCoupon = await this.couponService.validateCoupon({
        couponCode: couponCode.trim(),
        category: CouponAppliesTo.SUBSCRIPTION,
        amount: plan.price,
      });
      discountAmount = appliedCoupon.totalDiscount || 0;
      finalPrice = Math.max(0, Math.round((plan.price - discountAmount) * 100) / 100);
    }

    const baseUrl = config.frontendUrl.replace(/\/+$/, '');
    const unitAmountCents = Math.round(finalPrice * 100);

    const metadata = {
      userId: user._id.toString(),
      membershipPlanId: plan._id.toString(),
      paymentType: 'membership',
      couponCode: couponCode ? couponCode.trim().toUpperCase() : '',
      discountAmount: discountAmount.toString(),
      // Subscription being replaced (cancelled once the new one is paid).
      replacesPaymentId: current?.paymentId ?? '',
    };

    // Recurring membership: Stripe bills monthly or yearly until cancelled.
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: user.email,
      success_url: `${baseUrl}/membership/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/membership?checkout=cancelled`,
      metadata,
      subscription_data: { metadata },
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'gbp',
          unit_amount: unitAmountCents,
          recurring: { interval: stripeIntervalFor(plan.duration) },
          product_data: {
            name: `${plan.title}${appliedCoupon ? ` (Coupon: ${appliedCoupon.couponCode})` : ''}`,
            description: plan.content || undefined,
          },
        },
      }],
    });
    if (!session.url) throw new HttpException('Stripe checkout URL could not be created', 500);

    await this.paymentModel.findOneAndUpdate(
      { user: user._id, membershipPlan: plan._id, status: 'pending' },
      {
        user: user._id,
        membershipPlan: plan._id,
        amount: finalPrice,
        couponCode: couponCode ? couponCode.trim().toUpperCase() : undefined,
        discountAmount,
        paymentType: 'membership',
        status: 'pending',
        stripeCheckoutSessionId: session.id,
      },
      { upsert: true, new: true },
    );

    return {
      checkoutUrl: session.url,
      checkoutSessionId: session.id,
      originalPrice: plan.price,
      finalPrice,
      discountAmount,
    };
  }

  /**
   * Cancel the user's recurring membership at the end of the paid period.
   * They keep access until then; Stripe stops billing.
   */
  async cancelMembership(userId: string) {
    const current = await findActiveMembership(this.paymentModel, userId);
    if (!current) throw new HttpException('You do not have an active membership', 404);

    const payment = await this.paymentModel.findById(current.paymentId);
    if (!payment) throw new HttpException('Membership payment not found', 404);

    if (payment.stripeSubscriptionId) {
      const stripe = this.getStripeClient();
      await stripe.subscriptions.update(payment.stripeSubscriptionId, {
        cancel_at_period_end: true,
      });
    }
    payment.cancelAtPeriodEnd = true;
    await payment.save();

    return { ...current, cancelAtPeriodEnd: true };
  }
}
