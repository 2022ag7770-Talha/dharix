import { Module } from '@nestjs/common';
import { AppPrismaService } from '../common/services/prisma.service';

@Module({
  providers: [AppPrismaService],
  exports: [AppPrismaService],
})
export class DatabaseModule {}
