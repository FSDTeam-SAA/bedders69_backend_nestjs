import { Injectable, Logger } from '@nestjs/common';
import { addPlanPeriod } from '../../helpers/membership';
import { OrderService } from '../order/order.service';
import Stripe from 'stripe';
import config from 'src/app/config';
import { InjectModel } from '@nestjs/mongoose';
import { User, UserDocument } from '../user/entities/user.entity';
import { Model } from 'mongoose';
import { Payment, PaymentDocument } from '../payment/entities/payment.entity';
import {
  Subscribe,
  SubscribeDocument,
} from '../subscribe/entities/subscribe.entity';
import { Package, PackageDocument } from '../package/entities/package.entity';
import {
  Entitlement,
  EntitlementDocument,
} from '../entitlement/entities/entitlement.entity';
import type { Response } from 'express';
import { NotificationService } from '../notification/notification.service';
import { MembershipPlan, MembershipPlanDocument } from '../membership-plan/entities/membership-plan.entity';
import { CouponService } from '../coupon/coupon.service';

@Injectable()
export class WebhookService {
  private readonly stripe?: Stripe;
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,

    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,

    @InjectModel(Subscribe.name)
    private readonly subscribeModel: Model<SubscribeDocument>,

    @InjectModel(Package.name)
    private readonly packageModel: Model<PackageDocument>,

    @InjectModel(Entitlement.name)
    private readonly entitlementModel: Model<EntitlementDocument>,
    @InjectModel(MembershipPlan.name)
    private readonly membershipPlanModel: Model<MembershipPlanDocument>,
    private readonly notificationService: NotificationService,
    private readonly couponService: CouponService,
    private readonly orderService: OrderService,
  ) {
    if (config.stripe.secretKey) {
      this.stripe = new Stripe(config.stripe.secretKey);
    }
  }

  async handleWebhook(rawBody: Buffer, sig: string, res: Response) {
    if (!this.stripe || !config.stripe.webhookSecret) {
      return res
        .status(500)
        .json({ message: 'Stripe webhook is not configured' });
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        sig,
        config.stripe.webhookSecret,
      );
    } catch (err: any) {
      this.logger.error(`Webhook signature error: ${err.message}`);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    try {
      switch (event.type) {
        case 'payment_intent.succeeded':
          await this.handlePaymentIntentSucceeded(event, res);
          break;

        case 'payment_intent.payment_failed':
          await this.handlePaymentIntentFailed(event, res);
          break;
        case 'checkout.session.completed': {
          const session = event.data.object as Stripe.Checkout.Session;
          if (session.metadata?.paymentType === 'order') {
            await this.handleOrderCheckoutCompleted(session, res);
          } else {
            await this.handleMembershipCheckoutCompleted(event, res);
          }
          break;
        }
        case 'checkout.session.expired': {
          const session = event.data.object as Stripe.Checkout.Session;
          if (session.metadata?.paymentType === 'order' && session.metadata.checkoutGroupId) {
            await this.orderService.markGroupFailed(session.metadata.checkoutGroupId);
          }
          return res.json({ received: true });
        }

        // Recurring membership lifecycle
        case 'invoice.paid':
          await this.handleMembershipInvoicePaid(event, res);
          break;
        case 'customer.subscription.updated':
          await this.handleMembershipSubscriptionUpdated(event, res);
          break;
        case 'customer.subscription.deleted':
          await this.handleMembershipSubscriptionDeleted(event, res);
          break;

        default:
          this.logger.log(`Unhandled event type: ${event.type}`);
          return res.json({ received: true });
      }
    } catch (err: any) {
      this.logger.error(`Handler error: ${err.message}`);
      return res.status(500).send(`Webhook Handler Error: ${err.message}`);
    }
  }

  private async handlePaymentIntentSucceeded(
    event: Stripe.Event,
    res: Response,
  ) {
    const intent = event.data.object as Stripe.PaymentIntent;

    const payment = await this.paymentModel.findOne({
      stripePaymentIntentId: intent.id,
    });
    if (!payment) return res.json({ received: true });

    if (payment.status === 'completed') {
      this.logger.log(
        `Payment ${String(payment._id)} already processed, skipping (idempotent)`,
      );
      return res.json({ received: true });
    }

    payment.status = 'completed';
    await payment.save();

    await this.notifyPayment(payment, 'payment_succeeded');

    const paymentType = intent.metadata?.paymentType ?? payment.paymentType;

    if (paymentType === 'subscription') {
      await this.handleSubscriptionPayment(payment, intent, res);
    } else {
      await this.handlePackagePayment(payment, intent, res);
    }
  }

  private async handleSubscriptionPayment(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
    res: Response,
  ) {
    const subscribeId =
      payment.subscribe?.toString() ?? intent.metadata?.subscribeId;
    if (!subscribeId) return res.json({ received: true });

    const plan = await this.subscribeModel.findById(subscribeId);
    if (!plan) return res.json({ received: true });

    const alreadyAdded = plan.user?.some(
      (id) => id.toString() === payment.user.toString(),
    );
    if (!alreadyAdded) {
      plan.user = plan.user ?? [];
      plan.user.push(payment.user);
      await plan.save();
    }

    return res.json({
      received: true,
      type: 'subscription',
      userId: payment.user,
      planId: plan._id,
    });
  }

  private async handlePackagePayment(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
    res: Response,
  ) {
    const packageId = payment.package?.toString() ?? intent.metadata?.packageId;
    if (!packageId) return res.json({ received: true });

    const existingEntitlement = await this.entitlementModel.findOne({
      user: payment.user,
      package: packageId,
      status: 'active',
    });
    if (existingEntitlement) {
      this.logger.log(
        `Entitlement already active for user ${String(payment.user)} package ${String(packageId)}`,
      );
      return res.json({ received: true });
    }

    const pkg = await this.packageModel.findById(packageId);
    if (!pkg) return res.json({ received: true });

    const now = new Date();
    const endDate = new Date(
      now.getTime() + (pkg.durationDays || 30) * 24 * 60 * 60 * 1000,
    );

    await this.entitlementModel.create({
      user: payment.user,
      package: packageId,
      payment: payment._id,
      status: 'active',
      startDate: now,
      endDate,
      usageCount: 0,
      usageLimit: pkg.usageLimit || 0,
    });

    this.logger.log(
      `Entitlement activated for user ${String(payment.user)} package ${String(packageId)}`,
    );

    return res.json({
      received: true,
      type: 'package',
      userId: payment.user,
      packageId: pkg._id,
    });
  }

  private async handlePaymentIntentFailed(event: Stripe.Event, res: Response) {
    const intent = event.data.object as Stripe.PaymentIntent;

    const payment = await this.paymentModel.findOne({
      stripePaymentIntentId: intent.id,
    });
    if (payment) {
      payment.status = 'failed';
      await payment.save();
      await this.notifyPayment(payment, 'payment_failed');
    }

    return res.json({ received: true });
  }

  private async handleMembershipCheckoutCompleted(event: Stripe.Event, res: Response) {
    const session = event.data.object as Stripe.Checkout.Session;
    const payment = await this.paymentModel.findOne({ stripeCheckoutSessionId: session.id });
    if (!payment) return res.json({ received: true });
    if (payment.status === 'completed') return res.json({ received: true });
    const plan = await this.membershipPlanModel.findById(payment.membershipPlan);
    payment.status = 'completed';
    if (typeof session.payment_intent === 'string') payment.stripePaymentIntentId = session.payment_intent;
    if (typeof session.subscription === 'string') payment.stripeSubscriptionId = session.subscription;
    // Paid period; invoice.paid moves this forward on every renewal.
    payment.expiryDate = addPlanPeriod(new Date(), plan?.duration);
    payment.cancelAtPeriodEnd = false;
    await payment.save();

    // Switching plans: stop the old subscription so the member is not billed twice.
    const replacesPaymentId = session.metadata?.replacesPaymentId;
    if (replacesPaymentId && replacesPaymentId !== String(payment._id)) {
      await this.endReplacedMembership(replacesPaymentId);
    }
    if (plan && !plan.members.some((id) => id.toString() === payment.user.toString())) {
      plan.members.push(payment.user);
      await plan.save();
    }
    if (payment.couponCode) {
      await this.couponService.recordUsage(payment.couponCode);
    }
    await this.notifyPayment(payment, 'payment_succeeded');
    return res.json({ received: true, type: 'membership' });
  }

  /** Marketplace order paid. */
  private async handleOrderCheckoutCompleted(session: Stripe.Checkout.Session, res: Response) {
    const groupId = session.metadata?.checkoutGroupId;
    if (!groupId || session.payment_status !== 'paid') return res.json({ received: true });
    const intent = typeof session.payment_intent === 'string' ? session.payment_intent : undefined;
    const count = await this.orderService.markGroupPaid(groupId, intent);
    return res.json({ received: true, type: 'order', orders: count });
  }

  /** Subscription id from an invoice (old and new Stripe API shapes). */
  private invoiceSubscriptionId(invoice: any): string | undefined {
    const sub =
      invoice?.subscription ??
      invoice?.parent?.subscription_details?.subscription ??
      invoice?.lines?.data?.[0]?.subscription;
    return typeof sub === 'string' ? sub : sub?.id;
  }

  /** Renewal paid: extend the member's access to the new period end. */
  private async handleMembershipInvoicePaid(event: Stripe.Event, res: Response) {
    const invoice = event.data.object as any;
    const subscriptionId = this.invoiceSubscriptionId(invoice);
    if (!subscriptionId) return res.json({ received: true });

    const payment = await this.paymentModel.findOne({ stripeSubscriptionId: subscriptionId });
    if (!payment) return res.json({ received: true });

    const periodEnd: number | undefined = invoice?.lines?.data?.[0]?.period?.end;
    if (periodEnd) {
      const end = new Date(periodEnd * 1000);
      if (!payment.expiryDate || end > payment.expiryDate) payment.expiryDate = end;
    }
    payment.status = 'completed';
    if (typeof invoice.amount_paid === 'number' && invoice.amount_paid > 0) {
      payment.amount = invoice.amount_paid / 100;
    }
    await payment.save();
    return res.json({ received: true, type: 'membership_renewal' });
  }

  /** Member turned auto-renew off/on (e.g. from the Stripe portal). */
  private async handleMembershipSubscriptionUpdated(event: Stripe.Event, res: Response) {
    const sub = event.data.object as any;
    const payment = await this.paymentModel.findOne({ stripeSubscriptionId: sub.id });
    if (!payment) return res.json({ received: true });
    payment.cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);
    await payment.save();
    return res.json({ received: true });
  }

  /** Subscription ended (cancelled period over, or unpaid): remove access. */
  private async handleMembershipSubscriptionDeleted(event: Stripe.Event, res: Response) {
    const sub = event.data.object as any;
    const payment = await this.paymentModel.findOne({ stripeSubscriptionId: sub.id });
    if (!payment) return res.json({ received: true });
    payment.status = 'cancelled';
    payment.expiryDate = new Date();
    await payment.save();
    await this.membershipPlanModel.updateOne(
      { _id: payment.membershipPlan },
      { $pull: { members: payment.user } },
    );
    return res.json({ received: true, type: 'membership_ended' });
  }

  /** Stop a membership that has been replaced by a new plan. */
  private async endReplacedMembership(paymentId: string) {
    const old = await this.paymentModel.findById(paymentId);
    if (!old || old.status !== 'completed') return;
    if (old.stripeSubscriptionId && this.stripe) {
      try {
        await this.stripe.subscriptions.cancel(old.stripeSubscriptionId);
      } catch (err: any) {
        this.logger.error(`Could not cancel replaced subscription: ${err.message}`);
      }
    }
    old.status = 'cancelled';
    old.expiryDate = new Date();
    await old.save();
    await this.membershipPlanModel.updateOne(
      { _id: old.membershipPlan },
      { $pull: { members: old.user } },
    );
  }

  private async notifyPayment(
    payment: PaymentDocument,
    event: 'payment_succeeded' | 'payment_failed',
  ) {
    const user = await this.userModel
      .findById(payment.user)
      .select('fullName email')
      .lean();

    await this.notificationService.notifyEmail({
      event,
      recipientEmail: (user as any)?.email,
      recipientName: (user as any)?.fullName,
      recipientUserId: String(payment.user),
      templateData: {
        amount: Number(payment.amount || 0),
        currency: 'GBP',
      },
      metadata: {
        paymentId: String(payment._id),
        paymentType: payment.paymentType,
        status: payment.status,
        stripePaymentIntentId: payment.stripePaymentIntentId,
      },
    });
  }
}
