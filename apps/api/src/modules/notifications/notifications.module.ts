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
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { calculateShiftExpectedCash } from '../../common/utils/shift-cash';
import { DatabaseModule } from '../../database/database.module';
import { NotificationOtpService } from '../../notifications/notification-otp.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

export class UpdateNotificationPreferencesDto {
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() ownerWhatsAppNumber?: string | null;
  @IsOptional() @IsString() ownerAlertEmail?: string | null;
  @IsOptional() @IsBoolean() dailyClosingAutoTriggerOnZReport?: boolean;
  @IsOptional() @IsString() dailyClosingScheduledTime?: string;
  @IsOptional() @IsBoolean() includeStaffCommissionsInClosing?: boolean;
  @IsOptional() @IsBoolean() lowStockAlertEnabled?: boolean;
  @IsOptional() @IsIn(['INSTANT_ON_SALE', 'DAILY_DIGEST']) lowStockNotifyFrequency?: string;
  @IsOptional() @IsBoolean() trialExpiryRemindersEnabled?: boolean;
  @IsOptional() @IsString() webhookUrl?: string | null;
}

export class UpdateInventoryThresholdsDto {
  @IsInt() @Min(0) lowStockThreshold!: number;
  @IsInt() @Min(1) preferredReorderQty!: number;
}

export class CreateDraftPoFromLowStockDto {
  @IsArray() @IsString({ each: true }) productIds!: string[];
  @IsOptional() @IsString() storeId?: string;
}

export class SendDailyClosingDto {
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() shiftId?: string;
}

type ScopedNotifReq = {
  tenant: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  user: { id: string; name?: string; email?: string; isSuperAdmin?: boolean; isDharixManager?: boolean };
  storeUser?: {
    role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
    storeId?: string | null;
    storeStaffCode?: string | null;
  } | null;
};

export type NotificationActorScope = {
  companyId?: string;
  activeStoreId?: string;
  storeRole?: string;
  assignedStoreId?: string | null;
  storeStaffCode?: string | null;
  isSuperAdmin?: boolean;
  isDharixManager?: boolean;
};

export function normalizePakistanWhatsApp(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('92')) return digits;
  if (digits.startsWith('0')) return `92${digits.slice(1)}`;
  return digits;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: AppPrismaService) {}

  private assertManagerOrOwner(scope?: NotificationActorScope) {
    if (scope?.isSuperAdmin || scope?.isDharixManager) return;
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
  }

  private async resolveCompany(businessId: string, providedCompanyId?: string) {
    const company = providedCompanyId
      ? await this.prisma.company.findUnique({
          where: { id: providedCompanyId },
          include: {
            stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } },
            owner: { select: { id: true, name: true, email: true } },
          },
        })
      : await this.prisma.company.findUnique({
          where: { businessId },
          include: {
            stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } },
            owner: { select: { id: true, name: true, email: true } },
          },
        });
    if (!company) throw new NotFoundException('Company context not found');
    return company;
  }

  async ensurePreferences(companyId: string, storeId: string, defaultEmail?: string | null) {
    const existing = await this.prisma.notificationPreference.findUnique({
      where: { companyId_storeId: { companyId, storeId } },
    });
    if (existing) return existing;
    return this.prisma.notificationPreference.create({
      data: {
        companyId,
        storeId,
        ownerAlertEmail: defaultEmail || null,
        dailyClosingAutoTriggerOnZReport: true,
        dailyClosingScheduledTime: '22:00',
        includeStaffCommissionsInClosing: true,
        lowStockAlertEnabled: true,
        lowStockNotifyFrequency: 'INSTANT_ON_SALE',
        trialExpiryRemindersEnabled: true,
      },
    });
  }

  private async dispatchWebhookIfConfigured(
    webhookUrl: string | null | undefined,
    payload: Record<string, unknown>,
  ): Promise<'WEBHOOK_SENT' | 'WHATSAPP_READY'> {
    if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl.trim())) {
      return 'WHATSAPP_READY';
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(webhookUrl.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Dharix-Event': String(payload.category || 'ALERT') },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      return res.ok ? 'WEBHOOK_SENT' : 'WHATSAPP_READY';
    } catch (err) {
      this.logger.warn(`Webhook dispatch skipped/failed (${webhookUrl}): ${(err as Error)?.message}`);
      return 'WHATSAPP_READY';
    }
  }

  async getPreferences(businessId: string, storeIdParam?: string, scope?: NotificationActorScope) {
    this.assertManagerOrOwner(scope);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    const storeId = storeIdParam || scope?.activeStoreId || scope?.assignedStoreId || company.stores[0]?.id;
    if (!storeId) throw new NotFoundException('Active store not found');
    return this.ensurePreferences(company.id, storeId, company.owner?.email);
  }

  async updatePreferences(
    businessId: string,
    data: UpdateNotificationPreferencesDto,
    scope?: NotificationActorScope,
  ) {
    this.assertManagerOrOwner(scope);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    const storeId = data.storeId || scope?.activeStoreId || scope?.assignedStoreId || company.stores[0]?.id;
    if (!storeId) throw new NotFoundException('Active store not found');
    await this.ensurePreferences(company.id, storeId, company.owner?.email);

    const normalizedWa =
      data.ownerWhatsAppNumber !== undefined ? normalizePakistanWhatsApp(data.ownerWhatsAppNumber) : undefined;

    return this.prisma.notificationPreference.update({
      where: { companyId_storeId: { companyId: company.id, storeId } },
      data: {
        ...(normalizedWa !== undefined ? { ownerWhatsAppNumber: normalizedWa } : {}),
        ...(data.ownerAlertEmail !== undefined ? { ownerAlertEmail: data.ownerAlertEmail?.trim() || null } : {}),
        ...(data.dailyClosingAutoTriggerOnZReport !== undefined
          ? { dailyClosingAutoTriggerOnZReport: data.dailyClosingAutoTriggerOnZReport }
          : {}),
        ...(data.dailyClosingScheduledTime !== undefined
          ? { dailyClosingScheduledTime: data.dailyClosingScheduledTime }
          : {}),
        ...(data.includeStaffCommissionsInClosing !== undefined
          ? { includeStaffCommissionsInClosing: data.includeStaffCommissionsInClosing }
          : {}),
        ...(data.lowStockAlertEnabled !== undefined ? { lowStockAlertEnabled: data.lowStockAlertEnabled } : {}),
        ...(data.lowStockNotifyFrequency !== undefined
          ? { lowStockNotifyFrequency: data.lowStockNotifyFrequency }
          : {}),
        ...(data.trialExpiryRemindersEnabled !== undefined
          ? { trialExpiryRemindersEnabled: data.trialExpiryRemindersEnabled }
          : {}),
        ...(data.webhookUrl !== undefined ? { webhookUrl: data.webhookUrl?.trim() || null } : {}),
      },
    });
  }

  async sendTestAlert(businessId: string, userId: string, scope?: NotificationActorScope) {
    this.assertManagerOrOwner(scope);
    const company = await this.resolveCompany(businessId, scope?.companyId);
    const storeId = scope?.activeStoreId || scope?.assignedStoreId || company.stores[0]?.id;
    if (!storeId) throw new NotFoundException('Active store not found');
    const store = company.stores.find((s) => s.id === storeId) ?? company.stores[0];
    const pref = await this.ensurePreferences(company.id, storeId, company.owner?.email);

    const waText = [
      `🔔 *DHARIX TEST ALERT*`,
      `🏪 Store: ${store?.displayName || store?.name || company.name}`,
      `✅ Your automated Daily Closing, Low-Stock Reorder, and Trial/Renewal alerts are configured and ready.`,
      `📅 Sent: ${new Date().toLocaleString()}`,
    ].join('\n');

    const deliveryStatus = await this.dispatchWebhookIfConfigured(pref.webhookUrl, {
      category: 'DAILY_CLOSING_SUMMARY',
      severity: 'INFO',
      companyId: company.id,
      storeId,
      title: `Test Alert — ${store?.displayName || store?.name}`,
      messageBody: 'Automated notification channel test succeeded.',
      formattedWhatsAppText: waText,
      triggeredByUserId: userId,
    });

    return this.prisma.systemNotification.create({
      data: {
        companyId: company.id,
        storeId,
        targetRole: scope?.storeRole === 'STORE_MANAGER' ? 'STORE_MANAGER' : 'COMPANY_OWNER',
        category: 'DAILY_CLOSING_SUMMARY',
        severity: 'INFO',
        title: `Test Alert Verified (${store?.displayName || store?.name})`,
        messageBody:
          deliveryStatus === 'WEBHOOK_SENT'
            ? 'In-app Bell notification created and external Webhook URL responded with HTTP 200.'
            : 'In-app Bell notification created and formatted for 1-click WhatsApp dispatch.',
        formattedWhatsAppText: waText,
        actionUrl: '/settings',
        deliveryChannelStatus: deliveryStatus,
      },
    });
  }

  async listNotifications(
    businessId: string,
    userId: string,
    scope: NotificationActorScope,
    filters?: { category?: string; unreadOnly?: boolean; limit?: number },
  ) {
    // Strictly hide sensitive financial, low-stock reorder, and billing alerts from SALESPERSON accounts
    if (scope.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      return {
        unreadCount: 0,
        ownerWhatsAppNumber: null,
        notifications: [],
        restrictedForRole: true,
      };
    }

    let where: Prisma.SystemNotificationWhereInput;
    let ownerWhatsAppNumber: string | null = null;

    if (scope.isDharixManager && !scope.isSuperAdmin) {
      const assignments = await this.prisma.managerCompanyAssignment.findMany({
        where: { dharixManagerUserId: userId },
        select: { companyId: true },
      });
      const assignedIds = assignments.map((a) => a.companyId);
      where = {
        companyId: { in: assignedIds.length > 0 ? assignedIds : ['__none__'] },
        OR: [{ targetRole: 'DHARIX_MANAGER' }, { category: 'TRIAL_EXPIRY_REMINDER' }],
      };
    } else {
      const company = await this.resolveCompany(businessId, scope.companyId);
      const activeStoreId = scope.activeStoreId || scope.assignedStoreId || company.stores[0]?.id;

      if (activeStoreId) {
        const pref = await this.prisma.notificationPreference.findUnique({
          where: { companyId_storeId: { companyId: company.id, storeId: activeStoreId } },
          select: { ownerWhatsAppNumber: true },
        });
        ownerWhatsAppNumber = pref?.ownerWhatsAppNumber ?? null;
      }

      if (scope.storeRole === 'STORE_MANAGER' && !scope.isSuperAdmin) {
        const mgrStoreId = scope.assignedStoreId || activeStoreId;
        where = {
          companyId: company.id,
          targetRole: 'STORE_MANAGER',
          ...(mgrStoreId ? { OR: [{ storeId: mgrStoreId }, { storeId: null }] } : {}),
        };
      } else {
        // COMPANY_OWNER & SUPER_ADMIN see all branches for active company
        where = {
          companyId: company.id,
          targetRole: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SUPER_ADMIN'] },
        };
      }
    }

    if (filters?.category && filters.category !== 'ALL') {
      where.category = filters.category;
    }
    if (filters?.unreadOnly) {
      where.isRead = false;
    }

    const [unreadCount, notifications] = await Promise.all([
      this.prisma.systemNotification.count({
        where: { ...where, isRead: false },
      }),
      this.prisma.systemNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: Math.min(100, filters?.limit || 40),
        include: {
          store: { select: { id: true, name: true, displayName: true, city: true } },
          company: { select: { id: true, name: true } },
        },
      }),
    ]);

    return {
      unreadCount,
      ownerWhatsAppNumber,
      notifications,
      restrictedForRole: false,
    };
  }

  async markAsRead(businessId: string, id: string, scope: NotificationActorScope) {
    if (scope.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user.',
      });
    }
    const existing = await this.prisma.systemNotification.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Notification not found');
    return this.prisma.systemNotification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllAsRead(businessId: string, userId: string, scope: NotificationActorScope) {
    if (scope.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      return { updatedCount: 0 };
    }
    if (scope.isDharixManager && !scope.isSuperAdmin) {
      const assignments = await this.prisma.managerCompanyAssignment.findMany({
        where: { dharixManagerUserId: userId },
        select: { companyId: true },
      });
      const res = await this.prisma.systemNotification.updateMany({
        where: {
          companyId: { in: assignments.map((a) => a.companyId) },
          isRead: false,
        },
        data: { isRead: true },
      });
      return { updatedCount: res.count };
    }

    const company = await this.resolveCompany(businessId, scope.companyId);
    const res = await this.prisma.systemNotification.updateMany({
      where: {
        companyId: company.id,
        isRead: false,
        ...(scope.storeRole === 'STORE_MANAGER' && !scope.isSuperAdmin
          ? { targetRole: 'STORE_MANAGER', ...(scope.assignedStoreId ? { storeId: scope.assignedStoreId } : {}) }
          : {}),
      },
      data: { isRead: true },
    });
    return { updatedCount: res.count };
  }

  // ===================== DAILY CLOSING OWNER SUMMARY =====================

  async generateDailyClosingSummary(params: {
    businessId: string;
    companyId?: string;
    storeId?: string;
    shiftId?: string;
    closedByName?: string;
    closedByStaffCode?: string | null;
    countedCash?: number | null;
    cashVariance?: number | null;
    expectedCash?: number | null;
    enforceAutoTriggerPreference?: boolean;
  }) {
    const company = await this.resolveCompany(params.businessId, params.companyId);
    const store =
      company.stores.find((s) => s.id === params.storeId) ?? company.stores[0];
    if (!store) return null;

    const pref = await this.ensurePreferences(company.id, store.id, company.owner?.email);
    if (params.enforceAutoTriggerPreference && !pref.dailyClosingAutoTriggerOnZReport) {
      return null;
    }

    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date();
    dayEnd.setHours(23, 59, 59, 999);

    // Resolve active or latest shift for openingFloat so Daily Closing matches Z-Report 1-to-1
    let resolvedShiftId = params.shiftId;
    let resolvedFrom = dayStart;
    let resolvedOpeningFloat: number | undefined;

    if (resolvedShiftId && typeof this.prisma.registerShift?.findUnique === 'function') {
      const sh = await this.prisma.registerShift.findUnique({
        where: { id: resolvedShiftId },
        select: { openedAt: true, openingFloat: true },
      });
      if (sh) {
        resolvedFrom = sh.openedAt;
        resolvedOpeningFloat = Number(sh.openingFloat ?? 0);
      }
    } else if (typeof this.prisma.registerShift?.findFirst === 'function') {
      const todayShift = await this.prisma.registerShift.findFirst({
        where: { businessId: params.businessId, storeId: store.id, openedAt: { gte: dayStart } },
        orderBy: { openedAt: 'desc' },
        select: { id: true, openedAt: true, openingFloat: true },
      });
      if (todayShift) {
        resolvedShiftId = todayShift.id;
        resolvedFrom = todayShift.openedAt;
        resolvedOpeningFloat = Number(todayShift.openingFloat ?? 0);
      }
    }

    const [metrics, commissions] = await Promise.all([
      calculateShiftExpectedCash(this.prisma, {
        businessId: params.businessId,
        companyId: company.id,
        storeId: store.id,
        shiftId: resolvedShiftId,
        openingFloat: resolvedOpeningFloat ?? 0,
        from: resolvedFrom,
        to: dayEnd,
      }),
      pref.includeStaffCommissionsInClosing && typeof this.prisma.commissionLedger?.findMany === 'function'
        ? this.prisma.commissionLedger.findMany({
            where: {
              businessId: params.businessId,
              storeId: store.id,
              createdAt: { gte: dayStart, lte: dayEnd },
            },
          })
        : Promise.resolve([]),
    ]);

    const grossSales = metrics.grossSales;
    const totalDiscounts = metrics.totalDiscounts;
    const netSales = metrics.netSales;
    const cardTotal = metrics.paymentBreakdown.card;
    const easyPaisaTotal = metrics.paymentBreakdown.easypaisa;
    const jazzCashTotal = metrics.paymentBreakdown.jazzcash;
    const bankTotal = metrics.paymentBreakdown.bank;
    const giftCardTotal = metrics.paymentBreakdown.gift_card;
    const khataIssued = metrics.khataIssued;
    const khataCollected = metrics.cashKhataCollections;
    const cashDrawerExpenses = metrics.cashDrawerExpenses;
    const totalCommissions = commissions.reduce((acc, c) => acc + Number(c.commissionAmount ?? 0), 0);
    const estimatedGrossProfit = Math.round(metrics.estimatedGrossProfit);
    const topItemText = metrics.topItemText;
    const expectedCash = params.expectedCash ?? metrics.expectedCash;
    const countedCash = params.countedCash ?? expectedCash;
    const cashVariance = params.cashVariance ?? countedCash - expectedCash;
    const storeName = store.displayName || store.name;
    const closedByDisplay = params.closedByName
      ? `${params.closedByName}${params.closedByStaffCode ? ` (${params.closedByStaffCode})` : ''}`
      : 'Automated End-of-Day Digest';

    const digitalSum = cardTotal + easyPaisaTotal + jazzCashTotal + bankTotal;
    const waLines = [
      `📊 *DHARIX DAILY CLOSING SUMMARY*`,
      `🏪 Store: ${storeName} (${store.city} · ${store.registerNumber})`,
      `📅 Date: ${new Date().toLocaleDateString()} · Closed By: ${closedByDisplay}`,
      `────────────────────`,
      `🧾 Invoices: ${metrics.completedCount} | Returns: ${metrics.refundCount}`,
      `💰 Gross Sales: Rs. ${Math.round(grossSales).toLocaleString()} (Discounts: Rs. ${Math.round(totalDiscounts).toLocaleString()})`,
      `✅ Net Sales: Rs. ${Math.round(netSales).toLocaleString()}`,
      `💵 Cash in Drawer: Expected Rs. ${Math.round(expectedCash).toLocaleString()} | Counted Rs. ${Math.round(countedCash).toLocaleString()} (Variance: ${cashVariance >= 0 ? '+' : ''}Rs. ${Math.round(cashVariance).toLocaleString()})`,
      ...(metrics.cashGiftCardSales > 0
        ? [`🎁 Cash Gift Cards Sold: Rs. ${Math.round(metrics.cashGiftCardSales).toLocaleString()}`]
        : []),
      `📱 Digital & Card (Rs. ${Math.round(digitalSum).toLocaleString()}): EasyPaisa Rs. ${Math.round(easyPaisaTotal).toLocaleString()} · JazzCash Rs. ${Math.round(jazzCashTotal).toLocaleString()} · Card Rs. ${Math.round(cardTotal).toLocaleString()} · Bank Rs. ${Math.round(bankTotal).toLocaleString()}${giftCardTotal > 0 ? ` · Gift Cards Redeemed Rs. ${Math.round(giftCardTotal).toLocaleString()}` : ''}`,
      `📒 Khata Credit: Issued Rs. ${Math.round(khataIssued).toLocaleString()} | Collected Rs. ${Math.round(khataCollected).toLocaleString()}`,
      `💸 Cash Drawer Expenses: Rs. ${Math.round(cashDrawerExpenses).toLocaleString()}`,
      `📈 Est. Gross Profit: Rs. ${estimatedGrossProfit.toLocaleString()}`,
      ...(pref.includeStaffCommissionsInClosing && totalCommissions > 0
        ? [`🏆 Staff Commissions Earned: Rs. ${Math.round(totalCommissions).toLocaleString()}`]
        : []),
      `⭐ Top Item: ${topItemText}`,
    ];
    const formattedWhatsAppText = waLines.join('\n');

    const title = `Daily Closing Summary — ${storeName} (Rs. ${Math.round(netSales).toLocaleString()} Net)`;
    const messageBody = `${metrics.completedCount} invoice(s), ${metrics.refundCount} return(s). Expected Cash Rs. ${Math.round(expectedCash).toLocaleString()}, Variance Rs. ${Math.round(cashVariance).toLocaleString()}, Digital Rs. ${Math.round(digitalSum).toLocaleString()}, Est. Profit Rs. ${estimatedGrossProfit.toLocaleString()}.`;

    const deliveryStatus = await this.dispatchWebhookIfConfigured(pref.webhookUrl, {
      category: 'DAILY_CLOSING_SUMMARY',
      severity: Math.abs(cashVariance) > 0 ? 'WARNING' : 'INFO',
      companyId: company.id,
      storeId: store.id,
      title,
      messageBody,
      formattedWhatsAppText,
      metrics: {
        invoices: metrics.completedCount,
        returns: metrics.refundCount,
        grossSales,
        netSales,
        openingFloat: metrics.openingFloat,
        cashGiftCardSales: metrics.cashGiftCardSales,
        expectedCash,
        countedCash,
        cashVariance,
        digitalSum,
        khataIssued,
        khataCollected,
        cashDrawerExpenses,
        estimatedGrossProfit,
        topItemText,
      },
    });

    return this.prisma.systemNotification.create({
      data: {
        companyId: company.id,
        storeId: store.id,
        targetRole: 'COMPANY_OWNER',
        category: 'DAILY_CLOSING_SUMMARY',
        severity: Math.abs(cashVariance) > 0 ? 'WARNING' : 'INFO',
        title,
        messageBody,
        formattedWhatsAppText,
        actionUrl: '/reports',
        metadataJson: {
          storeName,
          invoices: metrics.completedCount,
          returns: metrics.refundCount,
          grossSales,
          netSales,
          openingFloat: metrics.openingFloat,
          cashGiftCardSales: metrics.cashGiftCardSales,
          expectedCash,
          countedCash,
          cashVariance,
          digitalSum,
          khataIssued,
          khataCollected,
          cashDrawerExpenses,
          estimatedGrossProfit,
          topItemText,
        },
        deliveryChannelStatus: deliveryStatus,
      },
    });
  }

  // ===================== REAL-TIME LOW-STOCK MONITORING =====================

  async checkAndNotifyLowStock(params: {
    businessId: string;
    companyId?: string;
    storeId?: string;
    productIds?: string[];
  }) {
    if (!params.storeId && !params.companyId) return [];
    const company = await this.resolveCompany(params.businessId, params.companyId);
    const storeId = params.storeId || company.stores[0]?.id;
    if (!storeId) return [];
    const store = company.stores.find((s) => s.id === storeId);
    if (!store) return [];

    const pref = await this.ensurePreferences(company.id, store.id, company.owner?.email);
    if (!pref.lowStockAlertEnabled) return [];

    const invItems = await this.prisma.inventoryItem.findMany({
      where: {
        businessId: params.businessId,
        storeId: store.id,
        ...(params.productIds?.length ? { productId: { in: params.productIds } } : {}),
      },
      include: {
        product: { select: { id: true, name: true, sku: true, unit: true, isActive: true, stockAlertLevel: true } },
      },
    });

    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const created: Array<{ id: string; productId: string }> = [];

    for (const inv of invItems) {
      if (!inv.product?.isActive) continue;
      const threshold = inv.lowStockThreshold ?? inv.product.stockAlertLevel ?? 5;
      if (inv.onHand > threshold) continue;

      const dedupeKey = `low-stock:${store.id}:${inv.product.id}`;
      const duplicate = await this.prisma.systemNotification.findFirst({
        where: {
          companyId: company.id,
          dedupeKey,
          isRead: false,
          createdAt: { gte: twentyFourHoursAgo },
        },
      });
      if (duplicate) continue;

      const isOutOfStock = inv.onHand <= 0;
      const severity = isOutOfStock ? 'CRITICAL' : 'WARNING';
      const storeName = store.displayName || store.name;
      const title = isOutOfStock
        ? `OUT OF STOCK: ${inv.product.name} (${storeName})`
        : `Low Stock: ${inv.product.name} (${inv.onHand} left ≤ threshold ${threshold})`;
      const messageBody = `${storeName} has ${inv.onHand} ${inv.product.unit} of ${inv.product.name} (SKU: ${inv.product.sku}), threshold ${threshold}. Suggested reorder: ${inv.preferredReorderQty} ${inv.product.unit}.`;
      const formattedWhatsAppText = [
        isOutOfStock ? `🚨 *OUT-OF-STOCK URGENT ALERT*` : `⚠️ *LOW-STOCK REORDER ALERT*`,
        `🏪 Branch: ${storeName} (${store.city})`,
        `📦 Item: ${inv.product.name} (SKU: ${inv.product.sku})`,
        `📉 Current Stock: ${inv.onHand} ${inv.product.unit} (Threshold: ${threshold})`,
        `🛒 Suggested Reorder Qty: ${inv.preferredReorderQty} ${inv.product.unit}`,
      ].join('\n');

      const deliveryStatus = await this.dispatchWebhookIfConfigured(pref.webhookUrl, {
        category: 'LOW_STOCK_ALERT',
        severity,
        companyId: company.id,
        storeId: store.id,
        productId: inv.product.id,
        sku: inv.product.sku,
        onHand: inv.onHand,
        lowStockThreshold: threshold,
        preferredReorderQty: inv.preferredReorderQty,
        title,
        messageBody,
        formattedWhatsAppText,
      });

      const notif = await this.prisma.systemNotification.create({
        data: {
          companyId: company.id,
          storeId: store.id,
          targetRole: 'STORE_MANAGER',
          category: 'LOW_STOCK_ALERT',
          severity,
          title,
          messageBody,
          formattedWhatsAppText,
          actionUrl: '/inventory?filter=low-stock',
          metadataJson: {
            productId: inv.product.id,
            sku: inv.product.sku,
            onHand: inv.onHand,
            lowStockThreshold: threshold,
            preferredReorderQty: inv.preferredReorderQty,
          },
          dedupeKey,
          deliveryChannelStatus: deliveryStatus,
        },
      });
      created.push({ id: notif.id, productId: inv.product.id });
    }

    return created;
  }

  async updateInventoryThresholds(
    businessId: string,
    inventoryId: string,
    data: UpdateInventoryThresholdsDto,
    scope: NotificationActorScope,
  ) {
    this.assertManagerOrOwner(scope);
    const inv = await this.prisma.inventoryItem.findFirst({
      where: { id: inventoryId, businessId },
    });
    if (!inv) throw new NotFoundException('Inventory item not found');
    return this.prisma.inventoryItem.update({
      where: { id: inv.id },
      data: {
        lowStockThreshold: data.lowStockThreshold,
        preferredReorderQty: data.preferredReorderQty,
      },
    });
  }

  async createDraftPoFromLowStock(
    businessId: string,
    userId: string,
    data: CreateDraftPoFromLowStockDto,
    scope: NotificationActorScope,
  ) {
    this.assertManagerOrOwner(scope);
    if (!data.productIds?.length) {
      throw new BadRequestException('Select at least one low-stock product to generate a Draft PO');
    }

    const company = await this.resolveCompany(businessId, scope.companyId);
    const storeId = data.storeId || scope.activeStoreId || scope.assignedStoreId || company.stores[0]?.id;
    if (!storeId) throw new NotFoundException('Active store not found');

    const fallbackSupplier = await this.prisma.supplier.findFirst({
      where: { businessId, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!fallbackSupplier) {
      throw new BadRequestException('Please add at least one Supplier before generating a Draft Purchase Order');
    }

    const invItems = await this.prisma.inventoryItem.findMany({
      where: { businessId, productId: { in: data.productIds } },
      include: { product: true },
    });
    if (invItems.length === 0) {
      throw new BadRequestException('No matching inventory products found');
    }

    // Group selected low-stock items by their last known Supplier (from GRN or prior PO), else fallbackSupplier
    const groupedBySupplier = new Map<
      string,
      Array<{ productId: string; name: string; reorderQty: number; unitCost: number }>
    >();

    for (const inv of invItems) {
      const lastGrnItem = await this.prisma.gRNItem.findFirst({
        where: { productId: inv.productId },
        orderBy: { id: 'desc' },
        include: { grn: { select: { supplierId: true } } },
      });
      const lastPoItem = !lastGrnItem
        ? await this.prisma.purchaseOrderItem.findFirst({
            where: { productId: inv.productId },
            orderBy: { id: 'desc' },
            include: { purchaseOrder: { select: { supplierId: true } } },
          })
        : null;

      const supId = lastGrnItem?.grn?.supplierId || lastPoItem?.purchaseOrder?.supplierId || fallbackSupplier.id;
      const list = groupedBySupplier.get(supId) ?? [];
      list.push({
        productId: inv.productId,
        name: inv.product.name,
        reorderQty: Math.max(1, inv.preferredReorderQty ?? 10),
        unitCost: Number(inv.product.costPrice ?? 0),
      });
      groupedBySupplier.set(supId, list);
    }

    const createdPos: Array<{ id: string; poNumber: string; supplierId: string; itemCount: number; totalAmount: number }> = [];
    const year = new Date().getFullYear();

    await this.prisma.$transaction(async (tx) => {
      let existingCount = await tx.purchaseOrder.count({ where: { businessId } });
      for (const [supplierId, lines] of groupedBySupplier.entries()) {
        existingCount += 1;
        let poNumber = `PO-${year}-${String(existingCount).padStart(4, '0')}`;
        const clash = await tx.purchaseOrder.findFirst({ where: { businessId, orderNumber: poNumber } });
        if (clash) {
          poNumber = `PO-${year}-${Date.now().toString().slice(-5)}`;
        }
        const subtotal = lines.reduce((acc, l) => acc + l.reorderQty * l.unitCost, 0);

        const po = await tx.purchaseOrder.create({
          data: {
            businessId,
            companyId: company.id,
            storeId,
            supplierId,
            orderNumber: poNumber,
            poNumber,
            status: 'DRAFT',
            orderDate: new Date(),
            subtotal,
            taxAmount: 0,
            shippingCost: 0,
            totalAmount: subtotal,
            notes: `Auto-generated Draft PO from Low-Stock Reorder Alert (${lines.length} item(s))`,
            createdByUserId: userId,
            items: {
              create: lines.map((l) => ({
                productId: l.productId,
                quantity: l.reorderQty,
                orderedQty: l.reorderQty,
                receivedQty: 0,
                unitCost: l.unitCost,
                lineTotal: l.reorderQty * l.unitCost,
              })),
            },
          },
        });

        createdPos.push({
          id: po.id,
          poNumber: po.poNumber || po.orderNumber,
          supplierId,
          itemCount: lines.length,
          totalAmount: subtotal,
        });
      }
    });

    return {
      createdCount: createdPos.length,
      purchaseOrders: createdPos,
    };
  }

  // ===================== AUTOMATED TRIAL & SUBSCRIPTION REMINDERS =====================

  async evaluateSubscriptionMilestones(companyId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        stores: { where: { isActive: true }, take: 1 },
        managerAssignments: { select: { dharixManagerUserId: true } },
      },
    });
    if (!company) return [];

    const now = Date.now();
    const created: Array<{ id: string; milestone: string }> = [];

    const emitIfNew = async (
      milestoneKey: string,
      severity: 'INFO' | 'WARNING' | 'CRITICAL',
      title: string,
      messageBody: string,
      formattedWhatsAppText: string,
    ) => {
      const dedupeKey = `sub-milestone:${company.id}:${milestoneKey}`;
      const exists = await this.prisma.systemNotification.findFirst({
        where: { companyId: company.id, dedupeKey },
      });
      if (exists) return;

      const notif = await this.prisma.systemNotification.create({
        data: {
          companyId: company.id,
          storeId: null,
          targetRole: 'COMPANY_OWNER',
          category: 'TRIAL_EXPIRY_REMINDER',
          severity,
          title,
          messageBody,
          formattedWhatsAppText,
          actionUrl: '/subscription',
          metadataJson: { planTier: company.planTier, milestone: milestoneKey },
          dedupeKey,
          deliveryChannelStatus: 'WHATSAPP_READY',
        },
      });
      created.push({ id: notif.id, milestone: milestoneKey });

      // Also notify assigned Dharix Account Manager for proactive conversion/renewal follow-up
      if (company.managerAssignments.length > 0) {
        const mgrDedupe = `mgr-sub-milestone:${company.id}:${milestoneKey}`;
        const mgrExists = await this.prisma.systemNotification.findFirst({
          where: { companyId: company.id, dedupeKey: mgrDedupe },
        });
        if (!mgrExists) {
          await this.prisma.systemNotification.create({
            data: {
              companyId: company.id,
              storeId: null,
              targetRole: 'DHARIX_MANAGER',
              category: 'TRIAL_EXPIRY_REMINDER',
              severity,
              title: `[Client Follow-Up] ${company.name} — ${title}`,
              messageBody: `Owner: ${company.owner?.name} (${company.owner?.email}). ${messageBody}`,
              formattedWhatsAppText,
              actionUrl: '/manager-admin',
              metadataJson: {
                companyId: company.id,
                companyName: company.name,
                ownerEmail: company.owner?.email,
                milestone: milestoneKey,
              },
              dedupeKey: mgrDedupe,
              deliveryChannelStatus: 'WHATSAPP_READY',
            },
          });
        }
      }
    };

    // 1. 3-Day Free Trial Milestones (<24h, <3h, Expired)
    if (company.planTier === 'TRIAL') {
      const msLeft = company.trialEndsAt.getTime() - now;
      const hoursLeft = msLeft / (1000 * 60 * 60);

      if (hoursLeft <= 0 || company.subscriptionStatus === 'EXPIRED') {
        await emitIfNew(
          'TRIAL_EXPIRED',
          'CRITICAL',
          'Your 3-Day Free Trial Has Ended',
          'Your 3-day free trial has ended — submit a JazzCash, EasyPaisa, or Raast transfer under /subscription (or request a 24h instant grace unlock) to keep your counter running.',
          `🚨 *DHARIX TRIAL EXPIRED*\n🏢 ${company.name}\nYour 3-day free trial has ended. Open /subscription to upgrade via JazzCash, EasyPaisa, or Raast (or activate 24h temporary grace).`,
        );
      } else if (hoursLeft <= 3) {
        await emitIfNew(
          'TRIAL_UNDER_3H',
          'CRITICAL',
          'Urgent: Less than 3 Hours Left in Free Trial',
          'Your 3-Day Free Trial expires in under 3 hours! Upgrade now under /subscription to avoid POS checkout interruption.',
          `🚨 *DHARIX URGENT REMINDER (<3h Left)*\n🏢 ${company.name}\nYour 3-Day Free Trial ends in less than 3 hours. Upgrade via JazzCash, EasyPaisa, or Raast to keep your counter running.`,
        );
      } else if (hoursLeft <= 24) {
        await emitIfNew(
          'TRIAL_UNDER_24H',
          'WARNING',
          'Less than 24 Hours Left in Your 3-Day Free Trial',
          'Your 3-Day Free Trial ends in less than 24 hours — upgrade via JazzCash, EasyPaisa, or Raast to keep your counter running.',
          `⏳ *DHARIX TRIAL REMINDER (<24h Left)*\n🏢 ${company.name}\nYour 3-Day Free Trial ends in less than 24 hours. Upgrade via JazzCash, EasyPaisa, or Raast under /subscription.`,
        );
      }
    }

    // 2. Paid Subscription Renewal Reminders (7 days, 3 days, 1 day before currentPeriodEndsAt)
    if (company.planTier !== 'TRIAL' && company.subscriptionStatus === 'ACTIVE' && company.currentPeriodEndsAt) {
      const daysLeft = (company.currentPeriodEndsAt.getTime() - now) / (1000 * 60 * 60 * 24);
      const endDateStr = company.currentPeriodEndsAt.toLocaleDateString();

      if (daysLeft <= 1 && daysLeft > -1) {
        await emitIfNew(
          `PAID_1D_${endDateStr}`,
          'CRITICAL',
          `Subscription Renews Tomorrow (${company.planTier} Plan)`,
          `Your ${company.planTier} subscription period ends on ${endDateStr}. Submit renewal payment under /subscription to prevent interruption.`,
          `🚨 *DHARIX RENEWAL DUE TOMORROW*\n🏢 ${company.name} (${company.planTier} Plan)\nPeriod Ends: ${endDateStr}\nRenew now via JazzCash, EasyPaisa, or Raast.`,
        );
      } else if (daysLeft <= 3 && daysLeft > 1) {
        await emitIfNew(
          `PAID_3D_${endDateStr}`,
          'WARNING',
          `Subscription Renewal Due in 3 Days (${company.planTier} Plan)`,
          `Your ${company.planTier} subscription expires on ${endDateStr}. Renew early under /subscription.`,
          `⚠️ *DHARIX RENEWAL REMINDER (3 Days Left)*\n🏢 ${company.name} (${company.planTier} Plan)\nPeriod Ends: ${endDateStr}`,
        );
      } else if (daysLeft <= 7 && daysLeft > 3) {
        await emitIfNew(
          `PAID_7D_${endDateStr}`,
          'INFO',
          `Upcoming Renewal in 7 Days (${company.planTier} Plan)`,
          `Friendly reminder: Your ${company.planTier} subscription renews on ${endDateStr}.`,
          `📅 *DHARIX RENEWAL NOTICE (7 Days)*\n🏢 ${company.name} (${company.planTier} Plan)\nRenewal Date: ${endDateStr}`,
        );
      }
    }

    return created;
  }

  async runScheduledDailyAlerts() {
    const companies = await this.prisma.company.findMany({
      include: { stores: { where: { isActive: true } } },
    });

    let closingCount = 0;
    let lowStockCount = 0;
    let subscriptionCount = 0;

    for (const company of companies) {
      const subAlerts = await this.evaluateSubscriptionMilestones(company.id);
      subscriptionCount += subAlerts.length;

      if (!company.businessId) continue;
      for (const store of company.stores) {
        const lsAlerts = await this.checkAndNotifyLowStock({
          businessId: company.businessId,
          companyId: company.id,
          storeId: store.id,
        });
        lowStockCount += lsAlerts.length;

        const closing = await this.generateDailyClosingSummary({
          businessId: company.businessId,
          companyId: company.id,
          storeId: store.id,
          enforceAutoTriggerPreference: false,
        });
        if (closing) closingCount += 1;
      }
    }

    return {
      processedCompanies: companies.length,
      closingSummariesGenerated: closingCount,
      lowStockAlertsGenerated: lowStockCount,
      subscriptionRemindersGenerated: subscriptionCount,
      executedAt: new Date().toISOString(),
    };
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  private scopeOf(req: ScopedNotifReq): NotificationActorScope {
    return {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      storeStaffCode: req.storeUser?.storeStaffCode,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    };
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  list(
    @Req() req: ScopedNotifReq,
    @Query('category') category?: string,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.service.listNotifications(req.tenant.id, req.user.id, this.scopeOf(req), {
      category,
      unreadOnly: unreadOnly === 'true',
    });
  }

  @Get('preferences')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getPreferences(@Req() req: ScopedNotifReq, @Query('storeId') storeId?: string) {
    return this.service.getPreferences(req.tenant.id, storeId, this.scopeOf(req));
  }

  @Patch('preferences')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updatePreferences(@Req() req: ScopedNotifReq, @Body() body: UpdateNotificationPreferencesDto) {
    return this.service.updatePreferences(req.tenant.id, body, this.scopeOf(req));
  }

  @Post('test')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  sendTest(@Req() req: ScopedNotifReq) {
    return this.service.sendTestAlert(req.tenant.id, req.user.id, this.scopeOf(req));
  }

  @Post('read-all')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  markAllRead(@Req() req: ScopedNotifReq) {
    return this.service.markAllAsRead(req.tenant.id, req.user.id, this.scopeOf(req));
  }

  @Post(':id/read')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  markRead(@Req() req: ScopedNotifReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markAsRead(req.tenant.id, id, this.scopeOf(req));
  }

  @Post('daily-closing/send')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  sendDailyClosing(@Req() req: ScopedNotifReq, @Body() body: SendDailyClosingDto) {
    const scope = this.scopeOf(req);
    if (scope.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
    return this.service.generateDailyClosingSummary({
      businessId: req.tenant.id,
      companyId: scope.companyId,
      storeId: body.storeId || scope.activeStoreId || scope.assignedStoreId || undefined,
      shiftId: body.shiftId,
      closedByName: req.user.name,
      closedByStaffCode: scope.storeStaffCode,
      enforceAutoTriggerPreference: false,
    });
  }

  @Patch('inventory/:inventoryId/thresholds')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updateThresholds(
    @Req() req: ScopedNotifReq,
    @Param('inventoryId', ParseUUIDPipe) inventoryId: string,
    @Body() body: UpdateInventoryThresholdsDto,
  ) {
    return this.service.updateInventoryThresholds(req.tenant.id, inventoryId, body, this.scopeOf(req));
  }

  @Post('low-stock/create-draft-po')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  createDraftPo(@Req() req: ScopedNotifReq, @Body() body: CreateDraftPoFromLowStockDto) {
    return this.service.createDraftPoFromLowStock(req.tenant.id, req.user.id, body, this.scopeOf(req));
  }
}

@Controller('cron')
export class CronAlertsController {
  constructor(private readonly service: NotificationsService) {}

  @Post('daily-alerts')
  runDailyAlerts(@Headers('x-cron-secret') cronSecret?: string) {
    const expectedSecret = process.env.CRON_SECRET || 'dharix-dev-cron-secret';
    if (cronSecret !== expectedSecret) {
      throw new ForbiddenException('Invalid x-cron-secret header');
    }
    return this.service.runScheduledDailyAlerts();
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [NotificationsController, CronAlertsController],
  providers: [NotificationsService, NotificationOtpService],
  exports: [NotificationsService, NotificationOtpService],
})
export class NotificationsModule {}
