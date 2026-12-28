import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { IsOptional, IsString } from 'class-validator';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { sendSecurityNotification } from '../../common/security/security.utils';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

export class RunBackupDto {
  @IsOptional() @IsString() triggerType?: 'SCHEDULED_DAILY' | 'MANUAL_ADMIN' | 'PRE_RESTORE_SAFETY';
}

export class RestoreBackupDto {
  @IsString() confirmText!: string;
}

type ScopedRequest = {
  tenant: { id: string; name?: string };
  user: { id: string; name?: string; email?: string; isSuperAdmin?: boolean };
  company?: { id: string; name?: string; planTier: string; subscriptionStatus: string } | null;
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { id?: string; role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' } | null;
};

const MAX_RETAINED_DAILY_BACKUPS = 14;
const UTF8_BOM = '\uFEFF';

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(csvEscape).join(',');
  const bodyLines = rows.map((row) => row.map(csvEscape).join(','));
  return UTF8_BOM + [headerLine, ...bodyLines].join('\r\n');
}

function getBackupDir(): string {
  const dir = resolve(process.cwd(), 'backups');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function formatDateTag(d = new Date()): string {
  return d.toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

@Injectable()
export class BackupsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackupsService.name);
  private schedulerInterval: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly prisma: AppPrismaService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
    // Lightweight background check every 6 hours to guarantee a daily automated platform snapshot
    this.schedulerInterval = setInterval(() => {
      this.ensureDailyPlatformBackup().catch((err) => {
        this.logger.warn(`Scheduled daily backup check skipped: ${err instanceof Error ? err.message : String(err)}`);
      });
    }, 6 * 60 * 60 * 1000);
    // Run an initial non-blocking check 20s after boot
    setTimeout(() => {
      this.ensureDailyPlatformBackup().catch(() => {});
    }, 20_000).unref();
  }

  onModuleDestroy() {
    if (this.schedulerInterval) {
      clearInterval(this.schedulerInterval);
      this.schedulerInterval = null;
    }
  }

  private async ensureDailyPlatformBackup() {
    if (typeof this.prisma.backupSnapshot?.findFirst !== 'function') return;
    const latest = await this.prisma.backupSnapshot.findFirst({
      where: { scope: 'PLATFORM_FULL', triggerType: 'SCHEDULED_DAILY' },
      orderBy: { createdAt: 'desc' },
    });
    const oneDayMs = 24 * 60 * 60 * 1000;
    if (!latest || Date.now() - new Date(latest.createdAt).getTime() >= oneDayMs) {
      await this.createPlatformBackup('SCHEDULED_DAILY');
    }
  }

  private assertCompanyOwner(storeRole?: string, isSuperAdmin?: boolean) {
    if (!isSuperAdmin && storeRole !== 'COMPANY_OWNER') {
      throw new ForbiddenException('Only Company Owners can access company backups and full tenant data exports');
    }
  }

  private async resolveCompany(businessId: string, companyId?: string) {
    if (companyId && typeof this.prisma.company?.findUnique === 'function') {
      const c = await this.prisma.company.findUnique({ where: { id: companyId } });
      if (c) return c;
    }
    if (typeof this.prisma.company?.findUnique === 'function') {
      return this.prisma.company.findUnique({ where: { businessId } });
    }
    return null;
  }

  private async pruneOldSnapshots(scope: 'PLATFORM_FULL' | 'TENANT_SNAPSHOT', companyId?: string) {
    if (typeof this.prisma.backupSnapshot?.findMany !== 'function') return;
    const oldSnapshots = await this.prisma.backupSnapshot.findMany({
      where: {
        scope,
        ...(companyId ? { companyId } : {}),
        ...(scope === 'PLATFORM_FULL' ? { triggerType: 'SCHEDULED_DAILY' } : {}),
      },
      orderBy: { createdAt: 'desc' },
      skip: MAX_RETAINED_DAILY_BACKUPS,
    });

    for (const snap of oldSnapshots) {
      try {
        if (snap.storagePathOrPayload && existsSync(snap.storagePathOrPayload)) {
          unlinkSync(snap.storagePathOrPayload);
        }
      } catch {
        // Ignore file delete errors
      }
      await this.prisma.backupSnapshot.delete({ where: { id: snap.id } });
    }
  }

  // ── 1. Platform-Wide Full Backups & Restore (SUPER_ADMIN / CRON) ──

  async createPlatformBackup(
    triggerType: 'SCHEDULED_DAILY' | 'MANUAL_ADMIN' | 'PRE_RESTORE_SAFETY' = 'MANUAL_ADMIN',
    createdByUserId?: string,
  ) {
    const [
      planConfigs,
      businesses,
      companies,
      stores,
      categories,
      products,
      productSerials,
      inventoryItems,
      customers,
      customerLedgerEntries,
      sales,
      saleItems,
      saleReturns,
      suppliers,
      purchaseOrders,
      grns,
      expenses,
      taxRules,
      commissionLedgers,
      payrollRuns,
    ] = await Promise.all([
      this.prisma.platformPlanConfig.findMany(),
      this.prisma.business.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          email: true,
          phone: true,
          address: true,
          currency: true,
          timezone: true,
          ntn: true,
          strn: true,
          fbrPosId: true,
          defaultTaxRate: true,
          isFbrEnabled: true,
          maxSalespersonDiscountPercent: true,
          requireManagerPinForReturns: true,
          blindShiftClose: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.prisma.company.findMany(),
      this.prisma.store.findMany(),
      this.prisma.category.findMany(),
      this.prisma.product.findMany(),
      this.prisma.productSerial.findMany(),
      this.prisma.inventoryItem.findMany(),
      this.prisma.customer.findMany(),
      this.prisma.customerLedgerEntry.findMany(),
      this.prisma.sale.findMany(),
      this.prisma.saleItem.findMany(),
      this.prisma.saleReturn.findMany({ include: { items: true } }),
      this.prisma.supplier.findMany(),
      this.prisma.purchaseOrder.findMany({ include: { items: true } }),
      this.prisma.goodsReceivedNote.findMany({ include: { items: true } }),
      this.prisma.expense.findMany(),
      this.prisma.taxRule.findMany(),
      this.prisma.commissionLedger.findMany(),
      this.prisma.payrollRun.findMany({ include: { items: true } }),
    ]);

    const recordCounts = {
      companies: companies.length,
      stores: stores.length,
      products: products.length,
      productSerials: productSerials.length,
      customers: customers.length,
      sales: sales.length,
      saleReturns: saleReturns.length,
      ledgerEntries: customerLedgerEntries.length,
      suppliers: suppliers.length,
      expenses: expenses.length,
      payrollRuns: payrollRuns.length,
    };

    const snapshotPayload = {
      meta: {
        schemaVersion: '1.0',
        scope: 'PLATFORM_FULL',
        triggerType,
        exportedAt: new Date().toISOString(),
        excludesRawPasswordsAndSecrets: true,
        recordCounts,
      },
      data: {
        planConfigs,
        businesses,
        companies,
        stores,
        taxRules,
        categories,
        products,
        productSerials,
        inventoryItems,
        customers,
        customerLedgerEntries,
        sales,
        saleItems,
        saleReturns,
        suppliers,
        purchaseOrders,
        grns,
        expenses,
        commissionLedgers,
        payrollRuns,
      },
    };

    const jsonString = JSON.stringify(snapshotPayload);
    const gzipped = gzipSync(Buffer.from(jsonString, 'utf8'));
    const fileName = `dharix-platform-${triggerType.toLowerCase()}-${formatDateTag()}.json.gz`;
    const filePath = join(getBackupDir(), fileName);
    writeFileSync(filePath, gzipped);

    const record = await this.prisma.backupSnapshot.create({
      data: {
        scope: 'PLATFORM_FULL',
        fileName,
        fileSizeBytes: gzipped.byteLength,
        recordCountsJson: recordCounts,
        triggerType,
        storagePathOrPayload: filePath,
        ...(createdByUserId ? { createdByUserId } : {}),
      },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    if (triggerType === 'SCHEDULED_DAILY') {
      await this.pruneOldSnapshots('PLATFORM_FULL');
    }

    return record;
  }

  async listPlatformBackups() {
    const snapshots = await this.prisma.backupSnapshot.findMany({
      where: { scope: 'PLATFORM_FULL' },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const totalSizeBytes = snapshots.reduce((sum, s) => sum + (s.fileSizeBytes ?? 0), 0);
    const latest = snapshots[0] ?? null;

    return {
      health: {
        status: latest ? 'HEALTHY' : 'NO_BACKUPS_YET',
        lastBackupAt: latest?.createdAt ?? null,
        totalSnapshots: snapshots.length,
        totalStorageBytes: totalSizeBytes,
        retentionDays: MAX_RETAINED_DAILY_BACKUPS,
      },
      snapshots: snapshots.map((s) => ({
        id: s.id,
        scope: s.scope,
        fileName: s.fileName,
        fileSizeBytes: s.fileSizeBytes,
        recordCounts: s.recordCountsJson,
        triggerType: s.triggerType,
        createdByName: s.createdBy?.name ?? 'Automated Scheduler',
        createdAt: s.createdAt,
        fileExistsOnDisk: existsSync(s.storagePathOrPayload),
      })),
    };
  }

  async getPlatformBackupBuffer(snapshotId: string, format: 'gz' | 'json' = 'gz') {
    const snapshot = await this.prisma.backupSnapshot.findFirst({
      where: { id: snapshotId, scope: 'PLATFORM_FULL' },
    });
    if (!snapshot) throw new NotFoundException('Platform backup snapshot not found');
    if (!existsSync(snapshot.storagePathOrPayload)) {
      throw new NotFoundException('Backup file not found on server storage');
    }

    const rawGz = readFileSync(snapshot.storagePathOrPayload);
    if (format === 'json') {
      const jsonBuf = gunzipSync(rawGz);
      return {
        fileName: snapshot.fileName.replace(/\.gz$/, ''),
        contentType: 'application/json; charset=utf-8',
        buffer: jsonBuf,
      };
    }

    return {
      fileName: snapshot.fileName,
      contentType: 'application/gzip',
      buffer: rawGz,
    };
  }

  async restorePlatformBackup(snapshotId: string, confirmText: string, actorUserId: string) {
    if (confirmText.trim() !== 'RESTORE') {
      throw new BadRequestException('Type RESTORE in uppercase to confirm snapshot restoration');
    }

    const target = await this.prisma.backupSnapshot.findFirst({
      where: { id: snapshotId, scope: 'PLATFORM_FULL' },
    });
    if (!target) throw new NotFoundException('Target backup snapshot not found');
    if (!existsSync(target.storagePathOrPayload)) {
      throw new NotFoundException('Snapshot archive file is missing on disk');
    }

    // 1. Always take a PRE_RESTORE_SAFETY backup BEFORE touching any table!
    const safetyBackup = await this.createPlatformBackup('PRE_RESTORE_SAFETY', actorUserId);

    // 2. Parse & validate target snapshot archive
    const rawGz = readFileSync(target.storagePathOrPayload);
    const parsed = JSON.parse(gunzipSync(rawGz).toString('utf8')) as {
      meta?: { scope?: string; recordCounts?: Record<string, number> };
      data?: {
        planConfigs?: Array<Record<string, unknown>>;
        companies?: Array<Record<string, unknown>>;
        stores?: Array<Record<string, unknown>>;
        taxRules?: Array<Record<string, unknown>>;
      };
    };

    if (!parsed?.data) {
      throw new BadRequestException('Backup archive payload is invalid or corrupted');
    }

    let restoredPlanConfigs = 0;
    let restoredCompanies = 0;
    let restoredStores = 0;

    // 3. Safely restore platform plan configs, company subscription states & store branch definitions without invalidating admin auth
    await this.prisma.$transaction(async (tx) => {
      for (const cfg of parsed.data?.planConfigs ?? []) {
        if (cfg.tier) {
          await tx.platformPlanConfig.updateMany({
            where: { tier: cfg.tier as 'TRIAL' | 'BASIC' | 'PRO' | 'ENTERPRISE' },
            data: {
              name: String(cfg.name ?? ''),
              tagline: cfg.tagline ? String(cfg.tagline) : null,
              pricePkr: Number(cfg.pricePkr ?? 0),
              maxStores: cfg.maxStores !== null && cfg.maxStores !== undefined ? Number(cfg.maxStores) : null,
              maxUsersPerStore:
                cfg.maxUsersPerStore !== null && cfg.maxUsersPerStore !== undefined ? Number(cfg.maxUsersPerStore) : null,
            },
          });
          restoredPlanConfigs += 1;
        }
      }

      for (const comp of parsed.data?.companies ?? []) {
        if (comp.id) {
          const updated = await tx.company.updateMany({
            where: { id: String(comp.id) },
            data: {
              name: String(comp.name ?? ''),
              planTier: comp.planTier as 'TRIAL' | 'BASIC' | 'PRO' | 'ENTERPRISE',
              subscriptionStatus: comp.subscriptionStatus as 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED',
              maxStores: comp.maxStores !== null && comp.maxStores !== undefined ? Number(comp.maxStores) : null,
              maxUsersPerStore:
                comp.maxUsersPerStore !== null && comp.maxUsersPerStore !== undefined ? Number(comp.maxUsersPerStore) : null,
            },
          });
          if (updated.count > 0) restoredCompanies += 1;
        }
      }

      for (const st of parsed.data?.stores ?? []) {
        if (st.id) {
          const updated = await tx.store.updateMany({
            where: { id: String(st.id) },
            data: {
              name: String(st.name ?? ''),
              city: String(st.city ?? 'Lahore'),
              address: st.address ? String(st.address) : null,
              phone: st.phone ? String(st.phone) : null,
              registerNumber: String(st.registerNumber ?? 'Register #1'),
              isActive: Boolean(st.isActive ?? true),
            },
          });
          if (updated.count > 0) restoredStores += 1;
        }
      }
    });

    sendSecurityNotification({
      event: 'BACKUP_RESTORED',
      subject: `Platform Backup Restored (${target.fileName})`,
      body: `Admin ${actorUserId} restored snapshot ${target.id} (${restoredCompanies} companies, ${restoredStores} stores). Safety snapshot: ${safetyBackup.fileName}.`,
    });

    return {
      success: true,
      restoredFromSnapshotId: target.id,
      restoredFromFileName: target.fileName,
      safetyBackupId: safetyBackup.id,
      safetyBackupFileName: safetyBackup.fileName,
      summary: {
        restoredPlanConfigs,
        restoredCompanies,
        restoredStores,
      },
    };
  }

  // ── 2. Company Owner Scoped Tenant Backups & Archive Export ──

  private async collectTenantArchiveData(businessId: string, companyId: string) {
    const [
      company,
      business,
      stores,
      taxRules,
      categories,
      products,
      inventoryItems,
      productSerials,
      customers,
      customerLedgerEntries,
      sales,
      saleItems,
      saleReturns,
      suppliers,
      purchaseOrders,
      grns,
      expenses,
      commissionLedger,
      payrollRuns,
    ] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId } }),
      this.prisma.business.findUnique({
        where: { id: businessId },
        select: {
          id: true,
          name: true,
          slug: true,
          email: true,
          phone: true,
          address: true,
          currency: true,
          timezone: true,
          ntn: true,
          strn: true,
          fbrPosId: true,
          defaultTaxRate: true,
          isFbrEnabled: true,
          createdAt: true,
        },
      }),
      this.prisma.store.findMany({ where: { companyId } }),
      this.prisma.taxRule.findMany({ where: { businessId } }),
      this.prisma.category.findMany({ where: { businessId } }),
      this.prisma.product.findMany({ where: { businessId } }),
      this.prisma.inventoryItem.findMany({ where: { businessId } }),
      this.prisma.productSerial.findMany({ where: { businessId } }),
      this.prisma.customer.findMany({ where: { businessId } }),
      this.prisma.customerLedgerEntry.findMany({ where: { businessId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.sale.findMany({ where: { businessId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.saleItem.findMany({ where: { sale: { businessId } } }),
      this.prisma.saleReturn.findMany({ where: { businessId }, include: { items: true }, orderBy: { createdAt: 'desc' } }),
      this.prisma.supplier.findMany({ where: { businessId } }),
      this.prisma.purchaseOrder.findMany({ where: { businessId }, include: { items: true } }),
      this.prisma.goodsReceivedNote.findMany({ where: { businessId }, include: { items: true } }),
      this.prisma.expense.findMany({ where: { businessId }, orderBy: { expenseDate: 'desc' } }),
      this.prisma.commissionLedger.findMany({ where: { businessId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.payrollRun.findMany({ where: { businessId }, include: { items: true }, orderBy: { createdAt: 'desc' } }),
    ]);

    const recordCounts = {
      stores: stores.length,
      products: products.length,
      inventoryItems: inventoryItems.length,
      productSerials: productSerials.length,
      customers: customers.length,
      customerLedgerEntries: customerLedgerEntries.length,
      sales: sales.length,
      saleItems: saleItems.length,
      saleReturns: saleReturns.length,
      suppliers: suppliers.length,
      purchaseOrders: purchaseOrders.length,
      grns: grns.length,
      expenses: expenses.length,
      commissionLedger: commissionLedger.length,
      payrollRuns: payrollRuns.length,
    };

    return {
      recordCounts,
      payload: {
        meta: {
          schemaVersion: '1.0',
          scope: 'TENANT_ARCHIVE',
          companyId,
          companyName: company?.name ?? business?.name ?? 'Dharix Store',
          exportedAt: new Date().toISOString(),
          recordCounts,
        },
        companyProfile: { company, business, taxRules },
        stores,
        categories,
        products,
        inventory: inventoryItems,
        productSerials,
        customers,
        customerLedgerEntries,
        sales,
        saleItems,
        saleReturns,
        suppliers,
        purchaseOrders,
        grns,
        expenses,
        commissionLedger,
        payrollRuns,
      },
    };
  }

  async listTenantBackups(
    businessId: string,
    scope?: { companyId?: string; storeRole?: string; isSuperAdmin?: boolean },
  ) {
    this.assertCompanyOwner(scope?.storeRole, scope?.isSuperAdmin);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) throw new NotFoundException('Company not found');

    const snapshots = await this.prisma.backupSnapshot.findMany({
      where: { scope: 'TENANT_SNAPSHOT', companyId: company.id },
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return {
      companyId: company.id,
      companyName: company.name,
      planTier: company.planTier,
      isTrialPlan: company.planTier === 'TRIAL',
      snapshots: snapshots.map((s) => ({
        id: s.id,
        fileName: s.fileName,
        fileSizeBytes: s.fileSizeBytes,
        recordCounts: s.recordCountsJson,
        triggerType: s.triggerType,
        createdByName: s.createdBy?.name ?? 'Company Owner',
        createdAt: s.createdAt,
        fileExistsOnDisk: existsSync(s.storagePathOrPayload),
      })),
    };
  }

  async createTenantBackup(
    businessId: string,
    userId: string,
    scope?: { companyId?: string; storeRole?: string; isSuperAdmin?: boolean },
  ) {
    this.assertCompanyOwner(scope?.storeRole, scope?.isSuperAdmin);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) throw new NotFoundException('Company not found');

    if (company.planTier === 'TRIAL') {
      throw new ForbiddenException(
        'Full company backup snapshots require a paid plan (Basic, Pro, or Enterprise). Upgrade to unlock on-demand backups.',
      );
    }

    const { recordCounts, payload } = await this.collectTenantArchiveData(businessId, company.id);
    const gzipped = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    const safeSlug = company.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'company';
    const fileName = `dharix-${safeSlug}-backup-${formatDateTag()}.json.gz`;
    const filePath = join(getBackupDir(), fileName);
    writeFileSync(filePath, gzipped);

    const record = await this.prisma.backupSnapshot.create({
      data: {
        scope: 'TENANT_SNAPSHOT',
        companyId: company.id,
        businessId,
        fileName,
        fileSizeBytes: gzipped.byteLength,
        recordCountsJson: recordCounts,
        triggerType: 'MANUAL_ADMIN',
        storagePathOrPayload: filePath,
        createdByUserId: userId,
      },
    });

    await this.pruneOldSnapshots('TENANT_SNAPSHOT', company.id);
    return record;
  }

  async getTenantBackupBuffer(
    businessId: string,
    snapshotId: string,
    format: 'gz' | 'json',
    scope?: { companyId?: string; storeRole?: string; isSuperAdmin?: boolean },
  ) {
    this.assertCompanyOwner(scope?.storeRole, scope?.isSuperAdmin);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) throw new NotFoundException('Company not found');

    const snapshot = await this.prisma.backupSnapshot.findFirst({
      where: { id: snapshotId, scope: 'TENANT_SNAPSHOT', companyId: company.id },
    });
    if (!snapshot) throw new NotFoundException('Company backup snapshot not found');
    if (!existsSync(snapshot.storagePathOrPayload)) {
      throw new NotFoundException('Backup file not found on storage');
    }

    const rawGz = readFileSync(snapshot.storagePathOrPayload);
    if (format === 'json') {
      return {
        fileName: snapshot.fileName.replace(/\.gz$/, ''),
        contentType: 'application/json; charset=utf-8',
        buffer: gunzipSync(rawGz),
      };
    }

    return {
      fileName: snapshot.fileName,
      contentType: 'application/gzip',
      buffer: rawGz,
    };
  }

  // ── 3. One-Click Full Tenant Archive JSON & Individual CSV Exports ──

  async exportTenantArchiveJson(
    businessId: string,
    scope?: { companyId?: string; storeRole?: string; isSuperAdmin?: boolean },
  ) {
    this.assertCompanyOwner(scope?.storeRole, scope?.isSuperAdmin);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) throw new NotFoundException('Company not found');

    if (company.planTier === 'TRIAL') {
      throw new ForbiddenException(
        'Full tenant JSON archive export is unlocked on Basic, Pro, and Enterprise plans. Trial accounts can preview today’s sales CSV.',
      );
    }

    const { payload } = await this.collectTenantArchiveData(businessId, company.id);
    const safeSlug = company.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'tenant';
    return {
      fileName: `Dharix_${safeSlug}_Full_Archive_${formatDateTag()}.json`,
      contentType: 'application/json; charset=utf-8',
      buffer: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
    };
  }

  async exportTenantCsv(
    businessId: string,
    dataset: string,
    filters: { from?: string; to?: string; storeId?: string },
    scope?: { companyId?: string; storeRole?: string; isSuperAdmin?: boolean },
  ) {
    this.assertCompanyOwner(scope?.storeRole, scope?.isSuperAdmin);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) throw new NotFoundException('Company not found');

    const storeFilter = filters.storeId && filters.storeId !== 'ALL' ? filters.storeId : undefined;
    const isTrial = company.planTier === 'TRIAL';

    // Trial Gate: Trial accounts can ONLY preview today's sales CSV
    if (isTrial && dataset !== 'sales') {
      throw new ForbiddenException(
        'This CSV export requires a paid plan (Basic, Pro, or Enterprise). On the 3-day free trial, you can preview today’s sales CSV.',
      );
    }

    let fromDate = filters.from ? new Date(`${filters.from}T00:00:00.000Z`) : undefined;
    let toDate = filters.to ? new Date(`${filters.to}T23:59:59.999Z`) : undefined;

    if (isTrial) {
      const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Karachi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      fromDate = new Date(`${todayStr}T00:00:00+05:00`);
      toDate = new Date(`${todayStr}T23:59:59+05:00`);
    }

    const dateRange =
      fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    if (dataset === 'products') {
      const products = await this.prisma.product.findMany({
        where: { businessId, ...(storeFilter ? { storeId: storeFilter } : {}) },
        include: {
          category: { select: { name: true } },
          store: { select: { name: true } },
          inventoryItems: { select: { onHand: true, available: true } },
        },
        orderBy: { name: 'asc' },
      });

      const csv = buildCsv(
        ['SKU', 'Barcode', 'Product Name', 'Category', 'Branch', 'Branch Stock', 'Unit', 'Cost Price (Rs.)', 'Retail Price (Rs.)', 'Tax Slab (%)', 'Requires Serial/IMEI'],
        products.map((p) => [
          p.sku,
          p.barcode ?? '',
          p.name,
          p.category?.name ?? 'Uncategorized',
          p.store?.name ?? 'Main Branch',
          p.inventoryItems[0]?.available ?? p.stockQuantity,
          p.unit,
          Number(p.costPrice),
          Number(p.salePrice),
          Number(p.taxRate ?? 0),
          p.requiresSerial ? 'Yes' : 'No',
        ]),
      );

      return { fileName: 'Products_And_Stock_Inventory.csv', csv };
    }

    if (dataset === 'sales') {
      const sales = await this.prisma.sale.findMany({
        where: {
          businessId,
          status: { not: 'VOID' },
          ...(storeFilter ? { storeId: storeFilter } : {}),
          ...(dateRange ? { createdAt: dateRange } : {}),
        },
        include: {
          store: { select: { name: true } },
          customer: { select: { name: true, phone: true } },
          createdBy: { select: { name: true } },
          soldBy: { select: { name: true } },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      const csv = buildCsv(
        ['Invoice #', 'Offline Ref', 'Date', 'Branch', 'Customer', 'Salesperson', 'Items', 'IMEIs / Serials', 'Subtotal (Rs.)', 'Discount (Rs.)', 'GST (Rs.)', 'Total (Rs.)', 'Payment Method', 'Status'],
        sales.map((s) => [
          s.saleNumber,
          s.offlineReceiptNumber ?? '',
          new Date(s.createdAt).toISOString(),
          s.store?.name ?? 'Main Branch',
          s.customer ? `${s.customer.name}${s.customer.phone ? ` (${s.customer.phone})` : ''}` : 'Walk-in',
          s.soldBy?.name ?? s.createdBy?.name ?? '',
          s.items.map((i) => `${i.productName} x${i.quantity}`).join(' | '),
          s.items
            .flatMap((i) => (i.serialNumbers?.length ? i.serialNumbers : i.serialNumber ? [i.serialNumber] : []))
            .join(' | '),
          Number(s.subtotal),
          Number(s.discount),
          Number(s.taxAmount ?? 0),
          Number(s.total),
          s.paymentMethod,
          s.status,
        ]),
      );

      return {
        fileName: isTrial ? 'Sales_Today_Trial_Preview.csv' : 'Sales_And_Line_Items.csv',
        csv,
      };
    }

    if (dataset === 'khata') {
      const customers = await this.prisma.customer.findMany({
        where: { businessId, isActive: true, ...(storeFilter ? { storeId: storeFilter } : {}) },
        orderBy: { name: 'asc' },
      });

      const csv = buildCsv(
        ['Customer Name', 'Phone', 'WhatsApp', 'Customer Type', 'Credit Limit (Rs.)', 'Current Balance (Rs.)', 'Last Payment Date', 'Notes'],
        customers.map((c) => [
          c.name,
          c.phone ?? '',
          c.whatsappNumber ?? c.phone ?? '',
          c.customerType,
          Number(c.creditLimit ?? 0),
          Number(c.currentBalance ?? c.outstandingBalance ?? 0),
          c.lastPaymentDate ? new Date(c.lastPaymentDate).toISOString().slice(0, 10) : '',
          c.notes ?? '',
        ]),
      );

      return { fileName: 'Customer_Khata_Balances_And_Ledger.csv', csv };
    }

    if (dataset === 'expenses') {
      const [expenses, suppliers] = await Promise.all([
        this.prisma.expense.findMany({
          where: {
            businessId,
            isActive: true,
            ...(storeFilter ? { storeId: storeFilter } : {}),
            ...(dateRange ? { expenseDate: dateRange } : {}),
          },
          include: { store: { select: { name: true } } },
          orderBy: { expenseDate: 'desc' },
        }),
        this.prisma.supplier.findMany({
          where: { businessId, isActive: true },
          orderBy: { name: 'asc' },
        }),
      ]);

      const rows: Array<Array<unknown>> = [
        ...expenses.map((e) => [
          'EXPENSE',
          new Date(e.expenseDate).toISOString().slice(0, 10),
          e.store?.name ?? 'Main Branch',
          e.category,
          e.vendorName ?? e.title ?? e.description,
          Number(e.amount),
          Number(e.taxAmount ?? 0),
          e.paymentMethod,
          e.referenceNumber ?? '',
        ]),
        ...suppliers.map((sup) => [
          'SUPPLIER_PAYABLE',
          new Date(sup.updatedAt).toISOString().slice(0, 10),
          'All Branches',
          'Supplier Payable Balance',
          sup.name,
          Number(sup.payableBalance ?? sup.outstandingBalance ?? 0),
          0,
          `Net ${sup.paymentTermsDays}d`,
          sup.phone ?? '',
        ]),
      ];

      const csv = buildCsv(
        ['Record Type', 'Date', 'Branch', 'Category', 'Vendor / Supplier', 'Amount / Payable (Rs.)', 'Input GST (Rs.)', 'Payment Source / Terms', 'Reference / Phone'],
        rows,
      );

      return { fileName: 'Expenses_And_Supplier_Payables.csv', csv };
    }

    throw new BadRequestException(`Unknown CSV export dataset "${dataset}". Expected: products, sales, khata, or expenses.`);
  }
}

@Controller('system/backups')
export class SystemBackupsController {
  constructor(
    private readonly service: BackupsService,
    private readonly jwtService: JwtService,
  ) {}

  private async verifySuperAdminOrCron(authHeader?: string, cronSecretHeader?: string): Promise<{ userId?: string; isCron: boolean }> {
    const expectedSecret = process.env.CRON_SECRET || 'dharix-dev-cron-secret';
    if (cronSecretHeader && cronSecretHeader === expectedSecret) {
      return { isCron: true };
    }
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Super Admin JWT or valid x-cron-secret header is required');
    }
    try {
      const token = authHeader.slice(7);
      const payload = await this.jwtService.verifyAsync<{ sub?: string; isSuperAdmin?: boolean }>(token, {
        secret: process.env.JWT_ACCESS_SECRET || 'dharix-dev-access-secret-key-change-me',
      });
      if (!payload?.isSuperAdmin) {
        throw new ForbiddenException('Platform Super Admin privileges required');
      }
      return { userId: payload.sub, isCron: false };
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new UnauthorizedException('Invalid or expired Super Admin token');
    }
  }

  @Post('run')
  async runPlatformBackup(
    @Headers('authorization') authHeader: string | undefined,
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Body() body: RunBackupDto,
  ) {
    const actor = await this.verifySuperAdminOrCron(authHeader, cronSecret);
    const triggerType = body?.triggerType || (actor.isCron ? 'SCHEDULED_DAILY' : 'MANUAL_ADMIN');
    return this.service.createPlatformBackup(triggerType, actor.userId);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  listPlatformBackups(@Req() req: { user?: { isSuperAdmin?: boolean } }) {
    if (!req.user?.isSuperAdmin) {
      throw new ForbiddenException('Platform Super Admin privileges required');
    }
    return this.service.listPlatformBackups();
  }

  @Get(':id/download')
  @UseGuards(JwtAuthGuard)
  async downloadPlatformBackup(
    @Req() req: { user?: { isSuperAdmin?: boolean } },
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
  ) {
    if (!req.user?.isSuperAdmin) {
      throw new ForbiddenException('Platform Super Admin privileges required');
    }
    const file = await this.service.getPlatformBackupBuffer(id, format === 'json' ? 'json' : 'gz');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.buffer);
  }

  @Post(':id/restore')
  @UseGuards(JwtAuthGuard)
  restorePlatformBackup(
    @Req() req: { user?: { id: string; isSuperAdmin?: boolean } },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RestoreBackupDto,
  ) {
    if (!req.user?.isSuperAdmin) {
      throw new ForbiddenException('Platform Super Admin privileges required');
    }
    return this.service.restorePlatformBackup(id, body.confirmText, req.user.id);
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('backups')
export class TenantBackupsController {
  constructor(private readonly service: BackupsService) {}

  @Get('tenant')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listTenantBackups(@Req() req: ScopedRequest) {
    return this.service.listTenantBackups(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeRole: req.storeUser?.role,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Post('tenant/run')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  runTenantBackup(@Req() req: ScopedRequest) {
    return this.service.createTenantBackup(req.tenant.id, req.user.id, {
      companyId: req.activeCompanyId,
      storeRole: req.storeUser?.role,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Get('tenant/:id/download')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async downloadTenantBackup(
    @Req() req: ScopedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
  ) {
    const file = await this.service.getTenantBackupBuffer(id ? req.tenant.id : req.tenant.id, id, format === 'json' ? 'json' : 'gz', {
      companyId: req.activeCompanyId,
      storeRole: req.storeUser?.role,
      isSuperAdmin: req.user.isSuperAdmin,
    });
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.buffer);
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('exports')
export class TenantExportsController {
  constructor(private readonly service: BackupsService) {}

  @Get('tenant/archive')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async exportTenantArchive(@Req() req: ScopedRequest, @Res() res: Response) {
    const file = await this.service.exportTenantArchiveJson(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeRole: req.storeUser?.role,
      isSuperAdmin: req.user.isSuperAdmin,
    });
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.buffer);
  }

  @Get('tenant/csv')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async exportTenantCsv(
    @Req() req: ScopedRequest,
    @Query('dataset') dataset: string,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Query('storeId') storeId: string | undefined,
    @Res() res: Response,
  ) {
    const result = await this.service.exportTenantCsv(
      req.tenant.id,
      dataset || 'sales',
      { from, to, storeId },
      {
        companyId: req.activeCompanyId,
        storeRole: req.storeUser?.role,
        isSuperAdmin: req.user.isSuperAdmin,
      },
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
    res.send(result.csv);
  }
}

@Module({
  imports: [DatabaseModule, AuthModule, JwtModule.register({})],
  controllers: [SystemBackupsController, TenantBackupsController, TenantExportsController],
  providers: [BackupsService],
  exports: [BackupsService],
})
export class BackupsModule {}
