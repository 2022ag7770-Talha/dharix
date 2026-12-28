import type { ApiHealthResponse } from '@dharx/types';
import { Controller, Get } from '@nestjs/common';
import { AppPrismaService } from '../../common/services/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: AppPrismaService) {}

  @Get()
  async check(): Promise<ApiHealthResponse> {
    await this.prisma.$queryRaw`SELECT 1`;

    return {
      status: 'ok',
      database: 'connected',
    };
  }
}
