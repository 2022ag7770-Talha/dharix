import { Injectable } from '@nestjs/common';
import { AppPrismaService } from '../../../common/services/prisma.service';

@Injectable()
export class FeaturesService {
  constructor(private readonly prisma: AppPrismaService) {}

  findAll(businessId: string) {
    return this.prisma.planFeature.findMany({
      where: {
        plan: {
          subscriptions: {
            some: {
              businessId,
              status: { in: ['ACTIVE', 'IN_GRACE'] },
            },
          },
        },
      },
      include: {
        feature: true,
        plan: true,
      },
    });
  }
}
