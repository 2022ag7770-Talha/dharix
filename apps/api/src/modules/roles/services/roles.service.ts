import { Injectable } from '@nestjs/common';
import { DEFAULT_SYSTEM_ROLES } from '../../../common/constants/app.constants';
import { AppPrismaService } from '../../../common/services/prisma.service';

@Injectable()
export class RolesService {
  constructor(private readonly prisma: AppPrismaService) {}

  async ensureDefaultRoles(businessId: string) {
    const existing = await this.prisma.role.findMany({
      where: { businessId },
    });
    const existingNames = new Set(existing.map((r) => r.name.toLowerCase()));

    for (const roleDef of Object.values(DEFAULT_SYSTEM_ROLES)) {
      if (!existingNames.has(roleDef.name.toLowerCase())) {
        await this.prisma.role.create({
          data: {
            businessId,
            name: roleDef.name,
            description: roleDef.description,
            isSystem: true,
            permissions: roleDef.permissions,
          },
        });
      }
    }
  }

  async findAll(businessId: string) {
    if (typeof this.prisma.role?.create === 'function') {
      await this.ensureDefaultRoles(businessId);
    }
    return this.prisma.role.findMany({
      where: { businessId },
      orderBy: { name: 'asc' },
    });
  }

  create(businessId: string, data: { name: string; description?: string; permissions: Record<string, boolean> }) {
    return this.prisma.role.create({
      data: {
        businessId,
        name: data.name,
        description: data.description,
        permissions: data.permissions,
      },
    });
  }
}
