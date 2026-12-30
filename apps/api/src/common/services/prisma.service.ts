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
    await this.ensureStoreReceiptConfigColumns();
    await this.ensureUserTotpColumns();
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

  /**
   * Idempotent startup guard: guarantees custom receipt content columns exist on
   * `store_receipt_configs` in production PostgreSQL/Supabase without ever dropping data.
   */
  private async ensureStoreReceiptConfigColumns() {
    try {
      await this.$executeRawUnsafe(`
        ALTER TABLE "store_receipt_configs"
          ADD COLUMN IF NOT EXISTS "receiptBusinessName" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptTagline" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptAddress" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptPhone" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptEmail" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptWebsite" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptNtn" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptStrn" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptFooterNote" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptReturnPolicy" TEXT,
          ADD COLUMN IF NOT EXISTS "receiptAccentColor" TEXT DEFAULT '#0B1E3B',
          ADD COLUMN IF NOT EXISTS "receiptShowLogo" BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS "receiptShowCashier" BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS "receiptShowSalesperson" BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS "receiptShowCustomer" BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS "receiptShowTaxBreakdown" BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS "receiptShowKhataSummary" BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS "receiptShowImeiSerial" BOOLEAN NOT NULL DEFAULT true;
      `);
    } catch (err) {
      this.logger.warn(
        `Non-fatal store_receipt_configs column auto-sync skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Idempotent startup guard: guarantees TOTP columns exist on `users`
   * in production PostgreSQL/Supabase without ever dropping data.
   */
  private async ensureUserTotpColumns() {
    try {
      await this.$executeRawUnsafe(`
        ALTER TABLE "users"
          ADD COLUMN IF NOT EXISTS "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS "totpPendingSecret" TEXT,
          ADD COLUMN IF NOT EXISTS "preferredTwoFactorMethod" TEXT NOT NULL DEFAULT 'EMAIL_OTP';
      `);
    } catch (err) {
      this.logger.warn(
        `Non-fatal users TOTP column auto-sync skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
