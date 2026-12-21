import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  CQC_NUMBER_MESSAGE,
  CQC_NUMBER_PATTERN,
  normalizeCqcNumber,
  ORGANIZATION_TYPES,
} from '../../../helpers/cqc';
import { USER_ROLES } from '../../user/entities/user.entity';
import type { UserRole } from '../../user/entities/user.entity';

export class CreateAuthDto {
  @ApiProperty({ example: 'Saurav Sarkar' })
  @IsString()
  fullName!: string;

  @ApiProperty({ required: false, example: 'Saurav' })
  @IsOptional()
  @IsString()
  firstName?: string;

  @ApiProperty({ required: false, example: 'Sarkar' })
  @IsOptional()
  @IsString()
  lastName?: string;

  @ApiProperty({ example: 'saurav@example.com' })
  @IsEmail(
    { require_tld: true },
    { message: 'Please provide a valid email address' },
  )
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'secret123' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password!: string;

  @ApiProperty({
    enum: USER_ROLES,
    required: false,
    example: 'family',
  })
  @IsOptional()
  @IsEnum(USER_ROLES)
  role?: UserRole;

  @ApiProperty({ required: false, example: '+44 123 456789' })
  @IsOptional()
  @IsString()
  phoneNumber?: string;

  @ApiProperty({ required: false, example: 'pending' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiProperty({ required: false, example: '123 High Street' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiProperty({ required: false, example: 'London' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiProperty({ required: false, example: 'SW1A 1AA' })
  @IsOptional()
  @IsString()
  postCode?: string;

  @ApiProperty({ required: false, example: '12345678' })
  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @ApiProperty({ required: false, example: '12345678' })
  @IsOptional()
  @IsString()
  registerNumber?: string;

  @ApiProperty({ required: false, example: 'https://example.com' })
  @IsOptional()
  @IsString()
  website?: string;

  @ApiProperty({ required: false, example: 'https://example.com' })
  @IsOptional()
  @IsString()
  websiteLink?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  logo?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  bannerUrl?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  coverPhoto?: string;

  @ApiProperty({ required: false, example: '1-101234567' })
  @Transform(({ value }) => normalizeCqcNumber(value) || undefined)
  @IsOptional()
  @Matches(CQC_NUMBER_PATTERN, { message: CQC_NUMBER_MESSAGE })
  cqcRegistrationNumber?: string;

  @ApiProperty({ required: false, enum: ORGANIZATION_TYPES })
  @IsOptional()
  @IsIn([...ORGANIZATION_TYPES], {
    message: `organizationType must be one of: ${ORGANIZATION_TYPES.join(', ')}`,
  })
  organizationType?: string;
}

export class LoginAuthDto {
  @ApiProperty({ example: 'saurav@example.com' })
  @IsEmail(
    { require_tld: true },
    { message: 'Please provide a valid email address' },
  )
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'secret123' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'saurav@example.com' })
  @IsEmail(
    { require_tld: true },
    { message: 'Please provide a valid email address' },
  )
  @IsNotEmpty()
  email!: string;
}

export class VerifyEmailDto {
  @ApiProperty({ example: 'saurav@example.com' })
  @IsEmail(
    { require_tld: true },
    { message: 'Please provide a valid email address' },
  )
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @IsNotEmpty()
  otp!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'saurav@example.com' })
  @IsEmail(
    { require_tld: true },
    { message: 'Please provide a valid email address' },
  )
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'newsecret123' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  newPassword!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'oldsecret123' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  oldPassword!: string;

  @ApiProperty({ example: 'newsecret123' })
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  newPassword!: string;
}
