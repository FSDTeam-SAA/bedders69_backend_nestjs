import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ORDER_FULFILLMENT_STATUSES } from '../entities/order.entity';

/** Delivery prices are decided here, never by the browser. */
export const SHIPPING_OPTIONS: Record<string, { label: string; price: number }> = {
  standard: { label: 'Standard Delivery (2-3 business days)', price: 5 },
  express: { label: 'Express Delivery (Next business day)', price: 10 },
  pickup: { label: 'Click & Collect', price: 0 },
};

export class CheckoutItemDto {
  @ApiProperty({ example: '6650f0c2a1b2c3d4e5f60718' })
  @IsMongoId({ message: 'Each cart item must have a valid product id' })
  id!: string;

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;
}

export class CheckoutDto {
  @ApiProperty({ type: [CheckoutItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Your cart is empty' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items!: CheckoutItemDto[];

  @ApiProperty({ enum: Object.keys(SHIPPING_OPTIONS), example: 'standard' })
  @IsIn(Object.keys(SHIPPING_OPTIONS), { message: 'Please choose a delivery option' })
  shippingOption!: string;

  @ApiProperty({ example: 'Jane Smith' })
  @IsString()
  @MinLength(2, { message: 'Please enter the recipient name' })
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: '1 High Street, Leeds, LS1 1AA', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiProperty({ required: false, example: 'WELCOME10' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  couponCode?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: ORDER_FULFILLMENT_STATUSES, example: 'shipped' })
  @IsIn([...ORDER_FULFILLMENT_STATUSES], {
    message: `status must be one of: ${ORDER_FULFILLMENT_STATUSES.join(', ')}`,
  })
  status!: string;
}
