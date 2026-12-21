import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsOptional, IsString } from 'class-validator';

export class ApplyToJobDto {
  @ApiPropertyOptional({
    example: 'I am interested in this position because...',
  })
  @IsOptional()
  @IsString()
  coverLetter?: string;

  @ApiPropertyOptional({ example: '£12.50 per hour' })
  @IsOptional()
  @IsString()
  expectedSalary?: string;

  @ApiPropertyOptional({ example: '2026-01-15' })
  @IsOptional()
  @IsString()
  availableFrom?: string;

  @ApiPropertyOptional({ type: 'string', format: 'binary', description: 'CV (PDF, Word or image)' })
  @IsOptional()
  cv?: unknown;
}

export class AdminJobActionDto {
  @ApiProperty({ example: '65f1c9f234df3c9342a58f00' })
  @IsMongoId()
  jobId!: string;

  @ApiPropertyOptional({ example: 'Profile meets requirements.' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpdateApplicationStatusDto {
  @ApiProperty({ example: 'shortlisted' })
  @IsString()
  status!: string;

  @ApiPropertyOptional({ example: 'Strong candidate profile.' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateApplicantDto {
  @ApiPropertyOptional({ example: 'James Okafor' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Senior Care Assistant' })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ example: '5 years' })
  @IsOptional()
  @IsString()
  experience?: string;

  @ApiPropertyOptional({ example: 'Manchester' })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({ example: 'New' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ example: 87 })
  @IsOptional()
  matchScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  documents?: { name: string; size: string }[];
}
