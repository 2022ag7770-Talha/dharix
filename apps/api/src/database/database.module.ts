import { Global, Module } from '@nestjs/common';
import { AppPrismaService } from '../common/services/prisma.service';

@Global()
@Module({
  providers: [AppPrismaService],
  exports: [AppPrismaService],
})
export class DatabaseModule {}
