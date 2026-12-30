import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class AppPrismaService extends PrismaClient implements OnModuleInit {
  private readonly logger = new Logger(AppPrismaService.name);

  constructor() {
    super({
      log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
    await this.ensureCompaniesColumns();
  }

  /**
   * Idempotent startup guard: guarantees recently added nullable/defaulted columns
   * on `companies` exist in production PostgreSQL/Supabase without ever dropping data.
   */
  private async ensureCompaniesColumns() {
    try {
      await this.$executeRawUnsafe(`
        ALTER TABLE "companies"
          ADD COLUMN IF NOT EXISTS "isCustom" BOOLEAN NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS "customPlanName" TEXT,
          ADD COLUMN IF NOT EXISTS "customPricePkr" DECIMAL(12, 2),
          ADD COLUMN IF NOT EXISTS "customMaxStores" INTEGER,
          ADD COLUMN IF NOT EXISTS "customMaxUsersPerStore" INTEGER,
          ADD COLUMN IF NOT EXISTS "customFeatureFlags" JSONB,
          ADD COLUMN IF NOT EXISTS "customBillingNotes" TEXT,
          ADD COLUMN IF NOT EXISTS "customExpiresAt" TIMESTAMP(3),
          ADD COLUMN IF NOT EXISTS "businessType" TEXT,
          ADD COLUMN IF NOT EXISTS "phone" TEXT,
          ADD COLUMN IF NOT EXISTS "address" TEXT,
          ADD COLUMN IF NOT EXISTS "ntnNumber" TEXT,
          ADD COLUMN IF NOT EXISTS "referredByManagerId" TEXT;
      `);
    } catch (err) {
      this.logger.warn(
        `Non-fatal companies column auto-sync skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
