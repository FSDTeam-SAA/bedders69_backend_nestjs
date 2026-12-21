import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import mongoose, { Types } from 'mongoose';
import { MEMBERSHIP_AUDIENCES } from '../../../helpers/membership';

export type MembershipPlanDocument = HydratedDocument<MembershipPlan>;

@Schema({ timestamps: true })
export class MembershipPlan {
  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ required: true })
  price!: number;

  @Prop({ required: true })
  date!: Date;

  @Prop({ required: true })
  content!: string;

  @Prop({ required: true, enum: ['monthly', 'yearly'] })
  duration!: string;

  @Prop({ default: false })
  isPopular!: boolean;

  /** Which account type can buy this plan ('all' = everyone). */
  @Prop({ type: String, enum: MEMBERSHIP_AUDIENCES, default: 'all' })
  audience!: string;

  /** Bullet points shown on the plan card. */
  @Prop({ type: [String], default: [] })
  features!: string[];

  /** Jobs that can be submitted per billing period. null/absent = unlimited. */
  @Prop({ type: Number, default: null })
  jobPostLimit?: number | null;

  @Prop({ type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] })
  members!: Types.ObjectId[];
}

export const MembershipPlanSchema =
  SchemaFactory.createForClass(MembershipPlan);
