import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { Roles } from '../../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../../common/guards/tenant-membership.guard';
import { JwtAuthGuard } from '../../../modules/auth/guards/jwt-auth.guard';
import { SubscriptionsService } from '../services/subscriptions.service';

export class SubmitPaymentRequestDto {
  @IsIn(['SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE']) targetPlanTier!: 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  @IsIn(['MONTHLY', 'ANNUAL']) billingCycle!: 'MONTHLY' | 'ANNUAL';
  @IsString() @MinLength(2) paymentMethod!: string;
  @IsOptional() @IsString() senderAccountName?: string;
  @IsString() senderPhoneOrAccount!: string;
  @IsString() transactionId!: string;
  @IsOptional() @IsString() receiptImageUrl?: string;
  @IsOptional() @IsString() receiptMimeType?: string;
  @IsOptional() @IsString() receiptFileName?: string;
  @IsOptional() @IsString() notes?: string;
}

type ScopedReq = {
  tenant: { id: string };
  user: { id: string; isSuperAdmin?: boolean };
  storeUser?: { role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' } | null;
};

@Controller('subscriptions')
export class PublicSubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Get('public-plans')
  getPublicPlans() {
    return this.subscriptionsService.getPublicPlans();
  }

  @Get('payment-accounts')
  getPaymentAccounts(@Query('audience') audience?: string) {
    return this.subscriptionsService.getActivePaymentAccounts(audience);
  }
}

@Controller('subscription')
export class TenantSubscriptionAccountsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Get('payment-accounts')
  getPaymentAccounts(@Query('audience') audience?: string) {
    return this.subscriptionsService.getActivePaymentAccounts(audience);
  }
}

@Controller('subscriptions')
@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  findCurrent(@Request() req: ScopedReq) {
    return this.subscriptionsService.findCurrent(req.tenant.id, {
      storeRole: req.storeUser?.role,
    });
  }

  @Get('features')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listFeatures(@Request() req: ScopedReq) {
    return this.subscriptionsService.listFeatures(req.tenant.id);
  }

  @Post('payment-requests')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  submitPaymentRequest(@Request() req: ScopedReq, @Body() body: SubmitPaymentRequestDto) {
    return this.subscriptionsService.submitPaymentRequest(req.tenant.id, req.user.id, body, {
      storeRole: req.storeUser?.role,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Post('request-grace')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  @HttpCode(HttpStatus.OK)
  requestGrace(@Request() req: ScopedReq) {
    return this.subscriptionsService.requestTemporaryGrace(req.tenant.id, {
      storeRole: req.storeUser?.role,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Patch('switch-plan')
  @Roles('OWNER')
  @HttpCode(HttpStatus.OK)
  switchPlan(@Request() req: ScopedReq, @Body('planId') planId: string) {
    return this.subscriptionsService.switchPlan(req.tenant.id, planId);
  }

  @Patch('switch-tier')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  switchTier(@Request() req: ScopedReq, @Body('planTier') planTier: string) {
    return this.subscriptionsService.switchTier(req.tenant.id, planTier);
  }
}
