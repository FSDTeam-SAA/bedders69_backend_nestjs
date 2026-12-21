import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument, Types } from 'mongoose';

export type PaymentDocument = HydratedDocument<Payment>;

@Schema({ timestamps: true })
export class Payment {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  user!: Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Subscribe' })
  subscribe?: Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Package' })
  package?: Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'MembershipPlan' })
  membershipPlan?: Types.ObjectId;

  @Prop()
  stripeCheckoutSessionId?: string;

  @Prop()
  amount!: number;

  @Prop()
  couponCode?: string;

  @Prop({ default: 0 })
  discountAmount?: number;

  @Prop({ default: 'subscription' })
  paymentType!: string;

  @Prop({
    type: String,
    enum: ['pending', 'completed', 'failed', 'refunded', 'cancelled'],
    default: 'pending',
  })
  status!: string;

  @Prop()
  stripePaymentIntentId!: string;

  @Prop()
  expiryDate?: Date;

  /** Stripe subscription behind a recurring membership. */
  @Prop({ index: true })
  stripeSubscriptionId?: string;

  /** The member cancelled; access continues until expiryDate. */
  @Prop({ default: false })
  cancelAtPeriodEnd?: boolean;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
