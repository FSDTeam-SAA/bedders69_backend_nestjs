import {
  Body,
  Controller,
  Post,
  Param,
  Req,
  UseGuards,
  Get,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { PaymentService } from './payment.service';
import type { Request } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import AuthGuard from 'src/app/middlewares/auth.guard';
import pick from 'src/app/helpers/pick';
import { USER_ROLES } from '../user/entities/user.entity';

@ApiTags('payment')
@Controller('payment')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post(':subscribeId')
  @ApiOperation({
    summary: 'Create payment intent for subscription',
  })
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'subscribeId', description: 'Subscription plan ID' })
  @UseGuards(AuthGuard(...USER_ROLES))
  async paySubscribe(
    @Req() req: Request,
    @Param('subscribeId') subscribeId: string,
  ) {
    const result = await this.paymentService.paySubscribe(
      req.user!.id,
      subscribeId,
    );
    return {
      message: 'Payment intent created successfully',
      data: result,
    };
  }

  @Post('create-package-checkout/:packageId')
  @ApiOperation({
    summary: 'Create payment intent for a package purchase',
  })
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'packageId', description: 'Package ID to purchase' })
  @UseGuards(
    AuthGuard(
      ...[
        'care_company',
        'agency',
        'supplier',
        'service_provider',
        'family',
        'carer',
      ],
    ),
  )
  @HttpCode(HttpStatus.CREATED)
  async createPackageCheckout(
    @Req() req: Request,
    @Param('packageId') packageId: string,
  ) {
    const result = await this.paymentService.createPackageCheckout(
      req.user!.id,
      packageId,
    );
    return {
      message: 'Package checkout created successfully',
      data: result,
    };
  }

  @Post('membership/cancel')
  @ApiOperation({ summary: 'Cancel my membership at the end of the paid period' })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard(...USER_ROLES))
  @HttpCode(HttpStatus.OK)
  async cancelMembership(@Req() req: Request) {
    const result = await this.paymentService.cancelMembership(req.user!.id);
    return { message: 'Your membership will end at the close of the current period', data: result };
  }

  @Post('create-membership-checkout/:membershipPlanId')
  @ApiOperation({ summary: 'Create a Stripe Checkout session for a membership plan' })
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'membershipPlanId', description: 'Membership plan ID' })
  @ApiBody({ required: false, schema: { type: 'object', properties: { couponCode: { type: 'string' } } } })
  @UseGuards(AuthGuard(...USER_ROLES))
  @HttpCode(HttpStatus.CREATED)
  async createMembershipCheckout(
    @Req() req: Request,
    @Param('membershipPlanId') membershipPlanId: string,
    @Body('couponCode') couponCode?: string,
  ) {
    const result = await this.paymentService.createMembershipCheckout(
      req.user!.id,
      membershipPlanId,
      couponCode,
    );
    return { message: 'Membership checkout created successfully', data: result };
  }

  @Get()
  @ApiOperation({ summary: 'Get all payments' })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard('admin'))
  @ApiQuery({
    name: 'searchTerm',
    required: false,
    type: String,
    example: '',
    description: 'Search by ',
  })
  @ApiQuery({
    name: 'paymentType',
    required: false,
    type: String,
    example: '',
    description: 'Filter by paymentType value',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    type: String,
    example: '',
    description: 'Filter by status value',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    example: 1,
    description: 'Page number. Default is 1',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 10,
    description: 'Items per page. Default is 10',
  })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    type: String,
    example: 'createdAt',
    description: 'Sort field. Default is createdAt',
  })
  @ApiQuery({
    name: 'sortOrder',
    required: false,
    enum: ['asc', 'desc'],
    example: 'desc',
    description: 'Sort order. Default is desc',
  })
  @HttpCode(HttpStatus.OK)
  async getAllPayment(@Req() req: Request) {
    const filters = pick(req.query, ['searchTerm', 'paymentType', 'status']);
    const options = pick(req.query, ['limit', 'page', 'sortBy', 'sortOrder']);
    const result = await this.paymentService.getAllPayment(filters, options);
    return {
      message: 'Payment retrieved successfully',
      meta: result.meta,
      data: result.data,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get payment by id' })
  @ApiParam({ name: 'id', type: String, description: 'Payment ID' })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard('admin'))
  @HttpCode(HttpStatus.OK)
  async getSinglePayment(@Param('id') id: string) {
    const result = await this.paymentService.getSinglePayment(id);
    return {
      message: 'Payment retrieved successfully',
      data: result,
    };
  }
}
