import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { MEMBERSHIP_AUDIENCES } from '../../../helpers/membership';
import {
  IsArray,
  IsIn,
  IsInt,
  Min,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateMembershipPlanDto {
  @ApiProperty({ example: 'Premium Plan' })
  @IsString()
  title!: string;

  @ApiProperty({ example: 99 })
  @Type(() => Number)
  @IsNumber()
  price!: number;

  @ApiProperty({ example: '2026-07-15' })
  @IsDateString()
  date!: string;

  @ApiProperty({ example: 'Access to premium benefits' })
  @IsString()
  content!: string;

  @ApiProperty({ enum: ['monthly', 'yearly'], example: 'monthly' })
  @IsEnum(['monthly', 'yearly'])
  duration!: string;

  @ApiProperty({ example: false, required: false })
  @IsBoolean()
  @IsOptional()
  isPopular?: boolean;

  @ApiProperty({ enum: MEMBERSHIP_AUDIENCES, required: false, example: 'care_company' })
  @IsOptional()
  @IsIn([...MEMBERSHIP_AUDIENCES], {
    message: `audience must be one of: ${MEMBERSHIP_AUDIENCES.join(', ')}`,
  })
  audience?: string;

  @ApiProperty({ type: [String], required: false, example: ['Listed in search', 'Post up to 5 jobs a month'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  features?: string[];

  @ApiProperty({ required: false, nullable: true, example: 5, description: 'Jobs per billing period; omit or null for unlimited' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  jobPostLimit?: number | null;
}
