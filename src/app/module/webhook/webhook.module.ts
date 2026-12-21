import { Module } from '@nestjs/common';
import { WebhookService } from './webhook.service';
import { WebhookController } from './webhook.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../user/entities/user.entity';
import { Payment, PaymentSchema } from '../payment/entities/payment.entity';
import {
  Subscribe,
  SubscribeSchema,
} from '../subscribe/entities/subscribe.entity';
import { Package, PackageSchema } from '../package/entities/package.entity';
import {
  Entitlement,
  EntitlementSchema,
} from '../entitlement/entities/entitlement.entity';
import { NotificationModule } from '../notification/notification.module';
import { MembershipPlan, MembershipPlanSchema } from '../membership-plan/entities/membership-plan.entity';
import { CouponModule } from '../coupon/coupon.module';
import { OrderModule } from '../order/order.module';

@Module({
  imports: [
    NotificationModule,
    CouponModule,
    OrderModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Subscribe.name, schema: SubscribeSchema },
      { name: Package.name, schema: PackageSchema },
      { name: Entitlement.name, schema: EntitlementSchema },
      { name: MembershipPlan.name, schema: MembershipPlanSchema },
    ]),
  ],
  controllers: [WebhookController],
  providers: [WebhookService],
})
export class WebhookModule {}
