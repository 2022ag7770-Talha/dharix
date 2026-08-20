import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppPrismaService } from '../services/prisma.service';
import { TENANT_HEADER } from '../decorators/tenant.decorator';
import { CanActivate, ExecutionContext } from '@nestjs/common';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: AppPrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const tenantHeader = request.headers[TENANT_HEADER.toLowerCase()];

    if (!tenantHeader) {
      throw new UnauthorizedException('Tenant header is missing');
    }

    const tenant = await this.prisma.business.findUnique({
      where: { id: tenantHeader },
    });

    if (!tenant) {
      throw new UnauthorizedException('Invalid tenant');
    }

    request.tenant = tenant;
    return true;
  }
}
