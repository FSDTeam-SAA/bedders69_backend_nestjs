import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import AuthGuard from 'src/app/middlewares/auth.guard';
import { USER_ROLES } from '../user/entities/user.entity';
import { CheckoutDto, UpdateOrderStatusDto } from './dto/checkout.dto';
import { OrderService } from './order.service';

@ApiTags('orders')
@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post('checkout')
  @ApiOperation({ summary: 'Create orders from the cart and start Stripe checkout' })
  @ApiBearerAuth('access-token')
  @ApiBody({ type: CheckoutDto })
  @UseGuards(AuthGuard(...USER_ROLES))
  @HttpCode(HttpStatus.CREATED)
  async checkout(@Req() req: Request, @Body() dto: CheckoutDto) {
    const data = await this.orderService.checkout(req.user!.id, dto);
    return { message: 'Checkout created', data };
  }

  @Get('my-orders')
  @ApiOperation({ summary: "The signed-in buyer's orders" })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard(...USER_ROLES))
  async myOrders(@Req() req: Request) {
    const data = await this.orderService.getMyOrders(req.user!.id);
    return { message: 'Orders retrieved', data };
  }
}

/** Supplier dashboard: orders, payouts and overview for the signed-in seller. */
@ApiTags('supplier')
@Controller('supplier')
export class SupplierOrderController {
  constructor(private readonly orderService: OrderService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Supplier dashboard numbers and monthly revenue' })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard('supplier'))
  async overview(@Req() req: Request) {
    const data = await this.orderService.getSupplierOverview(req.user!.id);
    return { success: true, message: 'Overview retrieved', data };
  }

  @Get('orders')
  @ApiOperation({ summary: "Paid orders for the signed-in supplier's products" })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard('supplier'))
  async orders(@Req() req: Request) {
    const data = await this.orderService.getSupplierOrders(req.user!.id);
    return { success: true, message: 'Orders retrieved', data };
  }

  @Patch('orders/:id/status')
  @ApiOperation({ summary: 'Update delivery status of an order' })
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'id', description: 'Order id' })
  @ApiBody({ type: UpdateOrderStatusDto })
  @UseGuards(AuthGuard('supplier'))
  async updateStatus(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    const data = await this.orderService.updateSupplierOrderStatus(req.user!.id, id, dto.status);
    return { success: true, message: 'Order status updated', data };
  }

  @Get('payments')
  @ApiOperation({ summary: 'Payouts for paid orders' })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard('supplier'))
  async payments(@Req() req: Request) {
    const data = await this.orderService.getSupplierPayments(req.user!.id);
    return { success: true, message: 'Payments retrieved', data };
  }
}
