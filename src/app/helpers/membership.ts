import { Model, Types } from 'mongoose';

/** Who a membership plan is sold to. 'all' = every organisation type. */
export const MEMBERSHIP_AUDIENCES = [
  'all',
  'care_company',
  'agency',
  'carer',
  'supplier',
  'service_provider',
] as const;
export type MembershipAudience = (typeof MEMBERSHIP_AUDIENCES)[number];

export const MEMBERSHIP_DURATIONS = ['monthly', 'yearly'] as const;

/** Stripe recurring interval for a plan duration. */
export const stripeIntervalFor = (duration?: string): 'month' | 'year' =>
  duration === 'yearly' ? 'year' : 'month';

/** End of one billing period starting at `from`. */
export const addPlanPeriod = (from: Date, duration?: string): Date => {
  const end = new Date(from);
  if (duration === 'yearly') end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  return end;
};

export interface ActiveMembership {
  paymentId: string;
  planId: string;
  title: string;
  price: number;
  duration: string;
  features: string[];
  jobPostLimit: number | null;
  startedAt: Date;
  periodStart: Date;
  renewsAt: Date;
  cancelAtPeriodEnd: boolean;
  isRecurring: boolean;
}

/**
 * The user's current membership: the latest completed membership payment
 * whose paid period has not ended. Older one-off payments without an expiry
 * date count for one plan period from when they were paid.
 */
export async function findActiveMembership(
  paymentModel: Model<any>,
  userId: string | Types.ObjectId,
): Promise<ActiveMembership | null> {
  const payments = await paymentModel
    .find({ user: userId, paymentType: 'membership', status: 'completed' })
    .sort({ updatedAt: -1 })
    .populate('membershipPlan')
    .lean();

  const now = new Date();
  for (const p of payments as any[]) {
    const plan = p.membershipPlan;
    if (!plan) continue;
    const paidAt = new Date(p.updatedAt || p.createdAt);
    const renewsAt = p.expiryDate
      ? new Date(p.expiryDate)
      : addPlanPeriod(paidAt, plan.duration);
    if (renewsAt <= now) continue;

    // Start of the current billing period (used for per-period limits).
    const periodStart = new Date(renewsAt);
    if (plan.duration === 'yearly') periodStart.setFullYear(periodStart.getFullYear() - 1);
    else periodStart.setMonth(periodStart.getMonth() - 1);

    return {
      paymentId: String(p._id),
      planId: String(plan._id),
      title: plan.title,
      price: plan.price,
      duration: plan.duration,
      features: plan.features || [],
      jobPostLimit:
        typeof plan.jobPostLimit === 'number' ? plan.jobPostLimit : null,
      startedAt: new Date(p.createdAt),
      periodStart,
      renewsAt,
      cancelAtPeriodEnd: Boolean(p.cancelAtPeriodEnd),
      isRecurring: Boolean(p.stripeSubscriptionId),
    };
  }
  return null;
}
