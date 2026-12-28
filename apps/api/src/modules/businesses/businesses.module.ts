import { Body, Controller, ForbiddenException, Get, Injectable, Module, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { DEFAULT_SYSTEM_ROLES } from '../../common/constants/app.constants';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

type CreateBusinessDto = {
  name: string;
  slug?: string;
  email?: string;
  phone?: string;
  address?: string;
  currency?: string;
  timezone?: string;
  ntn?: string;
  strn?: string;
  fbrPosId?: string;
  fbrApiUrl?: string;
  fbrToken?: string;
  defaultTaxRate?: number;
  isFbrEnabled?: boolean;
  maxSalespersonDiscountPercent?: number;
  requireManagerPinForReturns?: boolean;
  blindShiftClose?: boolean;
};

@Injectable()
export class BusinessesService {
  constructor(private readonly prisma: AppPrismaService) {}

  async listBusinesses(userId: string) {
    return this.prisma.business.findMany({
      where: {
        memberships: {
          some: {
            userId,
            isActive: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createBusiness(data: CreateBusinessDto, userId?: string) {
    const slug = data.slug ?? data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    if (!userId) {
      return this.prisma.business.create({
        data: {
          name: data.name,
          slug,
          email: data.email,
          phone: data.phone,
          address: data.address,
          currency: data.currency ?? 'PKR',
          timezone: data.timezone ?? 'Asia/Karachi',
        },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          name: data.name,
          slug,
          email: data.email,
          phone: data.phone,
          address: data.address,
          currency: data.currency ?? 'PKR',
          timezone: data.timezone ?? 'Asia/Karachi',
        },
      });

      const ownerRole = await tx.role.create({
        data: {
          businessId: business.id,
          name: DEFAULT_SYSTEM_ROLES.OWNER.name,
          description: DEFAULT_SYSTEM_ROLES.OWNER.description,
          isSystem: true,
          permissions: DEFAULT_SYSTEM_ROLES.OWNER.permissions,
        },
      });

      for (const roleDef of [
        DEFAULT_SYSTEM_ROLES.ADMIN,
        DEFAULT_SYSTEM_ROLES.STORE_MANAGER,
        DEFAULT_SYSTEM_ROLES.CASHIER,
      ]) {
        await tx.role.create({
          data: {
            businessId: business.id,
            name: roleDef.name,
            description: roleDef.description,
            isSystem: true,
            permissions: roleDef.permissions,
          },
        });
      }

      await tx.businessMembership.create({
        data: {
          userId,
          businessId: business.id,
          roleId: ownerRole.id,
          isActive: true,
        },
      });

      return business;
    });
  }

  async updateBusiness(id: string, data: Partial<CreateBusinessDto>) {
    return this.prisma.business.update({ where: { id }, data });
  }
}

@UseGuards(JwtAuthGuard)
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  @Get()
  async getBusinesses(@Req() request: { user: { id: string } }) {
    return this.businessesService.listBusinesses(request.user.id);
  }

  @Post()
  async createBusiness(@Req() request: { user: { id: string } }, @Body() body: CreateBusinessDto) {
    return this.businessesService.createBusiness(body, request.user.id);
  }

  @UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  @Patch(':id')
  async updateBusiness(
    @Req() request: { user: { id: string }; tenant: { id: string }; storeUser?: { role?: string } | null },
    @Param('id') id: string,
    @Body() body: Partial<CreateBusinessDto>,
  ) {
    if (request.storeUser?.role === 'SALESPERSON') {
      throw new ForbiddenException('Salespersons cannot modify business or tax settings');
    }
    if (id !== request.tenant.id) return null;
    return this.businessesService.updateBusiness(request.tenant.id, body);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [BusinessesController],
  providers: [BusinessesService],
})
export class BusinessesModule {}
