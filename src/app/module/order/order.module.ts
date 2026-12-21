import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Order, OrderSchema } from './entities/order.entity';
import { OrderController, SupplierOrderController } from './order.controller';
import { OrderService } from './order.service';
import { Product, ProductSchema } from '../product/entities/product.entity';
import {
  MarketplaceListing,
  MarketplaceListingSchema,
} from '../marketplace/entities/marketplace-listing.entity';
import { User, UserSchema } from '../user/entities/user.entity';
import { CouponModule } from '../coupon/coupon.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Product.name, schema: ProductSchema },
      { name: MarketplaceListing.name, schema: MarketplaceListingSchema },
      { name: User.name, schema: UserSchema },
    ]),
    CouponModule,
  ],
  controllers: [OrderController, SupplierOrderController],
  providers: [OrderService],
  exports: [OrderService],
})
export class OrderModule {}
