import { Injectable } from '@nestjs/common';
import { AppPrismaService } from '../../../common/services/prisma.service';

@Injectable()
export class PlansService {
  constructor(private readonly prisma: AppPrismaService) {}

  findAll() {
    return this.prisma.plan.findMany({
      where: { isActive: true },
      include: {
        planFeatures: {
          include: { feature: true },
          orderBy: { feature: { name: 'asc' } },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  findOne(id: string) {
    return this.prisma.plan.findFirst({
      where: { id, isActive: true },
      include: {
        planFeatures: {
          include: { feature: true },
          orderBy: { feature: { name: 'asc' } },
        },
      },
    });
  }
}
