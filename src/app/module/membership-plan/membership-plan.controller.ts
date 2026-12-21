import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { USER_ROLES } from '../user/entities/user.entity';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import AuthGuard from 'src/app/middlewares/auth.guard';
import { CreateMembershipPlanDto } from './dto/create-membership-plan.dto';
import { UpdateMembershipPlanDto } from './dto/update-membership-plan.dto';
import { MembershipPlanService } from './membership-plan.service';

@ApiTags('membership-plan')
@Controller('membership-plans')
export class MembershipPlanController {
  constructor(private readonly membershipPlanService: MembershipPlanService) {}

  @Post()
  @ApiOperation({ summary: 'Create membership plan' })
  @ApiBearerAuth('access-token')
  @ApiBody({ type: CreateMembershipPlanDto })
  @UseGuards(AuthGuard('admin'))
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() createMembershipPlanDto: CreateMembershipPlanDto) {
    const result = await this.membershipPlanService.create(
      createMembershipPlanDto,
    );

    return {
      message: 'Membership plan created successfully',
      data: result,
    };
  }

  @Get('my-membership')
  @ApiOperation({ summary: "Get the signed-in user's current membership" })
  @ApiBearerAuth('access-token')
  @UseGuards(AuthGuard(...USER_ROLES))
  async getMyMembership(@Req() req: Request) {
    const result = await this.membershipPlanService.getMyMembership(req.user!.id);
    return {
      message: result ? 'Current membership retrieved' : 'No active membership',
      data: result,
    };
  }

  @Get()
  @ApiOperation({ summary: 'Get membership plans (optionally for one account type)' })
  @ApiQuery({ name: 'audience', required: false, example: 'care_company' })
  async findAll(@Query('audience') audience?: string) {
    const result = await this.membershipPlanService.findAll(audience);

    return {
      message: 'Membership plans retrieved successfully',
      data: result,
    };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update membership plan' })
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'id', type: String, description: 'Membership plan ID' })
  @ApiBody({ type: UpdateMembershipPlanDto })
  @UseGuards(AuthGuard('admin'))
  async update(
    @Param('id') id: string,
    @Body() updateMembershipPlanDto: UpdateMembershipPlanDto,
  ) {
    const result = await this.membershipPlanService.update(
      id,
      updateMembershipPlanDto,
    );

    return {
      message: 'Membership plan updated successfully',
      data: result,
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete membership plan' })
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'id', type: String, description: 'Membership plan ID' })
  @UseGuards(AuthGuard('admin'))
  async remove(@Param('id') id: string) {
    const result = await this.membershipPlanService.remove(id);

    return {
      message: 'Membership plan deleted successfully',
      data: result,
    };
  }
}
