import { Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { FEATURE_KEY } from '../decorators/tenant.decorator';
import { AppPrismaService } from '../services/prisma.service';

@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: AppPrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const featureKey = this.reflector.getAllAndOverride<string>(FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!featureKey) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const tenant = request.tenant;

    if (!user || !tenant) {
      throw new UnauthorizedException();
    }

    const subscription = await this.prisma.subscription.findFirst({
      where: { businessId: tenant.id },
      include: {
        plan: {
          include: {
            planFeatures: {
              where: { feature: { key: featureKey } },
              include: { feature: true },
            },
          },
        },
      },
    });

    if (!subscription) {
      const feature = await this.prisma.feature.findFirst({
        where: { key: featureKey, isActive: true },
      });

      if (feature) {
        throw new ForbiddenException('Feature not available');
      }

      return true;
    }

    const planFeature = subscription.plan.planFeatures[0];
    if (!planFeature || !planFeature.isEnabled) {
      throw new ForbiddenException('Feature not available in current plan');
    }

    return true;
  }
}
