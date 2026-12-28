import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsNumber, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class CreateTaxRuleDto {
  @IsString() @MinLength(1) name!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) rate!: number;
  @IsOptional() @IsString() pctCode?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class UpdateTaxRuleDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) rate?: number;
  @IsOptional() @IsString() pctCode?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

const DEFAULT_PAKISTAN_TAX_SLABS = [
  { name: '0% (Exempt)', rate: 0, pctCode: '00000000', isDefault: true },
  { name: '5% Reduced GST', rate: 5, pctCode: '00000000', isDefault: false },
  { name: '15% Services GST', rate: 15, pctCode: '00000000', isDefault: false },
  { name: '18% Standard GST', rate: 18, pctCode: '00000000', isDefault: false },
];

type TaxScopeRequest = {
  tenant: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' } | null;
};

@Injectable()
export class TaxRulesService {
  constructor(private readonly prisma: AppPrismaService) {}

  private assertCanManageTaxRules(storeRole?: string) {
    if (storeRole && storeRole !== 'COMPANY_OWNER' && storeRole !== 'STORE_MANAGER') {
      throw new ForbiddenException('Only Company Owners and Store Managers can modify Tax & GST rules');
    }
  }

  async listTaxRules(businessId: string, scope?: { companyId?: string; storeId?: string }) {
    const where: Prisma.TaxRuleWhereInput = {
      businessId,
      isActive: true,
      ...(scope?.companyId ? { companyId: scope.companyId } : {}),
      ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
    };

    const existing = await this.prisma.taxRule.findMany({
      where,
      orderBy: [{ rate: 'asc' }, { createdAt: 'asc' }],
    });

    // Ensure every store starts with sensible default Pakistan GST slabs if none exist yet
    if (existing.length === 0) {
      const created = [];
      for (const slab of DEFAULT_PAKISTAN_TAX_SLABS) {
        const rule = await this.prisma.taxRule.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            name: slab.name,
            rate: slab.rate,
            pctCode: slab.pctCode,
            isDefault: slab.isDefault,
            isActive: true,
          },
        });
        created.push(rule);
      }
      return created;
    }

    return existing;
  }

  async createTaxRule(
    businessId: string,
    data: CreateTaxRuleDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertCanManageTaxRules(scope?.storeRole);

    return this.prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.taxRule.updateMany({
          where: {
            businessId,
            isActive: true,
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          },
          data: { isDefault: false },
        });
      }

      const rule = await tx.taxRule.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          name: data.name.trim(),
          rate: new Prisma.Decimal(data.rate),
          pctCode: data.pctCode?.trim() || '00000000',
          isDefault: Boolean(data.isDefault),
          isActive: true,
        },
      });

      if (data.isDefault && typeof tx.business?.update === 'function') {
        await tx.business.update({
          where: { id: businessId },
          data: { defaultTaxRate: new Prisma.Decimal(data.rate) },
        });
      }

      return rule;
    });
  }

  async updateTaxRule(
    businessId: string,
    id: string,
    data: UpdateTaxRuleDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertCanManageTaxRules(scope?.storeRole);

    const existing = await this.prisma.taxRule.findFirst({
      where: {
        id,
        businessId,
        isActive: true,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
      },
    });
    if (!existing) {
      throw new NotFoundException('Tax rule not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.taxRule.updateMany({
          where: {
            businessId,
            isActive: true,
            ...(existing.storeId ? { storeId: existing.storeId } : {}),
          },
          data: { isDefault: false },
        });
      }

      const updated = await tx.taxRule.update({
        where: { id: existing.id },
        data: {
          ...(data.name !== undefined ? { name: data.name.trim() } : {}),
          ...(data.rate !== undefined ? { rate: new Prisma.Decimal(data.rate) } : {}),
          ...(data.pctCode !== undefined ? { pctCode: data.pctCode.trim() || null } : {}),
          ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
        },
      });

      if (data.isDefault && typeof tx.business?.update === 'function') {
        await tx.business.update({
          where: { id: businessId },
          data: { defaultTaxRate: updated.rate },
        });
      }

      return updated;
    });
  }

  async removeTaxRule(
    businessId: string,
    id: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertCanManageTaxRules(scope?.storeRole);

    const rules = await this.prisma.taxRule.findMany({
      where: {
        businessId,
        isActive: true,
        ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
      },
    });

    if (rules.length <= 1) {
      throw new BadRequestException('At least one active GST slab must remain configured');
    }

    const target = rules.find((r) => r.id === id);
    if (!target) {
      throw new NotFoundException('Tax rule not found');
    }

    return this.prisma.taxRule.update({
      where: { id: target.id },
      data: { isActive: false, isDefault: false },
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('tax-rules')
export class TaxRulesController {
  constructor(private readonly service: TaxRulesService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  list(@Req() req: TaxScopeRequest) {
    return this.service.listTaxRules(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  create(@Req() req: TaxScopeRequest, @Body() body: CreateTaxRuleDto) {
    return this.service.createTaxRule(req.tenant.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  update(
    @Req() req: TaxScopeRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTaxRuleDto,
  ) {
    return this.service.updateTaxRule(req.tenant.id, id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  remove(@Req() req: TaxScopeRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.removeTaxRule(req.tenant.id, id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [TaxRulesController],
  providers: [TaxRulesService],
  exports: [TaxRulesService],
})
export class TaxRulesModule {}
