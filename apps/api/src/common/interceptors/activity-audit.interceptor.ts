import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AppPrismaService } from '../services/prisma.service';
import { getClientIp, type ClientIpRequestLike } from '../utils/client-ip.util';
import { RealtimeEventsService } from '../../modules/events/realtime-events.module';

interface MutatingRequest extends ClientIpRequestLike {
  method?: string;
  originalUrl?: string;
  url?: string;
  body?: Record<string, unknown>;
  params?: Record<string, string>;
  user?: {
    id?: string;
    email?: string;
    isSuperAdmin?: boolean;
    isDharixManager?: boolean;
    platformRole?: string | null;
    activeBusinessId?: string;
    activeStoreId?: string;
    activeRole?: { name?: string };
  };
  tenant?: { id?: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { role?: string; storeStaffCode?: string | null };
}

interface AuditClassification {
  action: string;
  entityType: string;
  summary: string;
}

function classifyMutation(
  method: string,
  path: string,
  body: Record<string, unknown> | undefined,
  responseData: unknown,
): AuditClassification | null {
  const cleanPath = path.split('?')[0].replace(/^\/api/, '');
  const respObj =
    responseData && typeof responseData === 'object'
      ? (responseData as Record<string, unknown>)
      : undefined;
  const itemName =
    (typeof body?.name === 'string' && body.name.trim()) ||
    (typeof respObj?.name === 'string' && respObj.name.trim()) ||
    (typeof body?.title === 'string' && body.title.trim()) ||
    '';

  // Skip auth (handled explicitly by AuthService), health, sync heartbeats, and read-only lookups
  if (
    cleanPath.startsWith('/auth') ||
    cleanPath.startsWith('/health') ||
    cleanPath.startsWith('/events') ||
    cleanPath.startsWith('/pos-controls/verify-pin') ||
    cleanPath.startsWith('/notifications')
  ) {
    return null;
  }

  // Products & price changes
  if (cleanPath.startsWith('/products')) {
    if (method === 'DELETE') {
      return {
        action: 'PRODUCT_DELETED',
        entityType: 'Product',
        summary: `Product deactivated/deleted${itemName ? `: ${itemName}` : ''}`,
      };
    }
    if (method === 'PATCH' || method === 'PUT') {
      const hasPriceEdit =
        body && (body.salePrice !== undefined || body.costPrice !== undefined);
      const priceNote = hasPriceEdit
        ? ` (sale: ${body?.salePrice ?? 'unchanged'}, cost: ${body?.costPrice ?? 'unchanged'})`
        : '';
      return {
        action: hasPriceEdit ? 'PRODUCT_PRICE_CHANGED' : 'PRODUCT_UPDATED',
        entityType: 'Product',
        summary: `${hasPriceEdit ? 'Product price updated' : 'Product updated'}${itemName ? `: ${itemName}` : ''}${priceNote}`,
      };
    }
    if (method === 'POST' && cleanPath.includes('/bulk-import')) {
      return {
        action: 'PRODUCT_IMPORTED',
        entityType: 'Product',
        summary: 'Bulk product catalog imported via Excel/CSV',
      };
    }
    if (method === 'POST') {
      return {
        action: 'PRODUCT_CREATED',
        entityType: 'Product',
        summary: `Product created${itemName ? `: ${itemName}` : ''}`,
      };
    }
  }

  // Inventory stock adjustments & bulk adjustments
  if (cleanPath.startsWith('/inventory')) {
    const qtyDelta = body?.quantity ?? body?.delta ?? body?.adjustment ?? '';
    const reasonText = typeof body?.reason === 'string' && body.reason.trim() ? ` — ${body.reason.trim()}` : '';
    return {
      action: 'STOCK_ADJUSTED',
      entityType: 'Inventory',
      summary: `Inventory stock adjusted${qtyDelta !== '' ? ` (qty: ${qtyDelta})` : ''}${reasonText}`,
    };
  }

  // Suppliers: GRN, Return-to-Vendor (RTV), Purchase Orders, Vendor ledger payouts
  if (cleanPath.startsWith('/suppliers')) {
    if (cleanPath.includes('/rtv') || cleanPath.includes('/vendor-return')) {
      const rtvNum = typeof respObj?.rtvNumber === 'string' ? ` (${respObj.rtvNumber})` : '';
      return {
        action: 'RTV_RECORDED',
        entityType: 'VendorReturn',
        summary: `Return to Vendor (RTV) recorded${rtvNum}`,
      };
    }
    if (cleanPath.includes('/grn')) {
      const grnNum = typeof respObj?.grnNumber === 'string' ? ` (${respObj.grnNumber})` : '';
      return {
        action: 'GRN_RECORDED',
        entityType: 'GoodsReceivedNote',
        summary: `Goods Received Note (GRN) recorded${grnNum}`,
      };
    }
    if (cleanPath.includes('/purchase-orders')) {
      return {
        action: 'PURCHASE_ORDER_UPDATED',
        entityType: 'PurchaseOrder',
        summary: `Supplier Purchase Order ${method === 'POST' ? 'created' : 'updated'}`,
      };
    }
    if (cleanPath.includes('/payout') || cleanPath.includes('/payment')) {
      return {
        action: 'SUPPLIER_PAYOUT_RECORDED',
        entityType: 'SupplierLedger',
        summary: `Supplier payout recorded${body?.amount ? ` (Rs. ${body.amount})` : ''}`,
      };
    }
    return {
      action: 'SUPPLIER_UPDATED',
      entityType: 'Supplier',
      summary: `Supplier ${method === 'POST' ? 'created' : method === 'DELETE' ? 'removed' : 'updated'}${itemName ? `: ${itemName}` : ''}`,
    };
  }

  // Sale void / cancel (Sale returns already write SALE_RETURNED inside returns.module.ts)
  if (cleanPath.startsWith('/sales')) {
    if (cleanPath.includes('/void') || cleanPath.includes('/cancel')) {
      const reason = typeof body?.reason === 'string' && body.reason.trim() ? ` — ${body.reason.trim()}` : '';
      return {
        action: 'SALE_VOIDED',
        entityType: 'Sale',
        summary: `Sale invoice voided${reason}`,
      };
    }
    return null;
  }

  // Users / Store Staff management
  if (cleanPath.startsWith('/users') || cleanPath.includes('/staff')) {
    const emailLabel = typeof body?.email === 'string' ? body.email : itemName;
    if (method === 'DELETE') {
      return {
        action: 'USER_DELETED',
        entityType: 'User',
        summary: `Staff/user account removed${emailLabel ? `: ${emailLabel}` : ''}`,
      };
    }
    if (method === 'POST') {
      return {
        action: 'USER_CREATED',
        entityType: 'User',
        summary: `Staff/user account created${emailLabel ? `: ${emailLabel}` : ''}`,
      };
    }
    return {
      action: 'USER_UPDATED',
      entityType: 'User',
      summary: `Staff/user account updated${emailLabel ? `: ${emailLabel}` : ''}`,
    };
  }

  // Settings, Business profile, Store branding/receipt config, Tax rules, POS security rules
  if (
    cleanPath.startsWith('/businesses') ||
    cleanPath.startsWith('/stores') ||
    cleanPath.startsWith('/tax-rules') ||
    cleanPath.startsWith('/pos-controls') ||
    cleanPath.startsWith('/loyalty/config')
  ) {
    return {
      action: 'SETTINGS_UPDATED',
      entityType: cleanPath.startsWith('/tax-rules')
        ? 'TaxRule'
        : cleanPath.startsWith('/stores')
          ? 'Store'
          : 'Settings',
      summary: `Configuration updated via ${method} ${cleanPath}`,
    };
  }

  // Stock Transfers
  if (cleanPath.startsWith('/stock-transfers')) {
    return {
      action: 'STOCK_TRANSFER_UPDATED',
      entityType: 'StockTransfer',
      summary: `Inter-branch stock transfer updated (${method} ${cleanPath})`,
    };
  }

  return null;
}

@Injectable()
export class ActivityAuditInterceptor implements NestInterceptor {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<MutatingRequest>();
    const method = (req?.method || 'GET').toUpperCase();
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      return next.handle();
    }

    const url = req.originalUrl || req.url || '';
    return next.handle().pipe(
      tap((responseData) => {
        if (!req.user?.id) return;
        const classified = classifyMutation(method, url, req.body, responseData);
        if (!classified) return;

        const ipAddress = getClientIp(req);
        const uaRaw = req.headers?.['user-agent'];
        const userAgent =
          typeof uaRaw === 'string'
            ? uaRaw.slice(0, 300)
            : Array.isArray(uaRaw) && uaRaw[0]
              ? uaRaw[0].slice(0, 300)
              : null;

        const actorRole = req.user.isSuperAdmin
          ? 'SUPER_ADMIN'
          : req.user.isDharixManager
            ? 'DHARIX_MANAGER'
            : req.storeUser?.role || req.user.activeRole?.name || 'STAFF';

        const respObj =
          responseData && typeof responseData === 'object'
            ? (responseData as Record<string, unknown>)
            : undefined;
        const entityId =
          req.params?.id ||
          (typeof respObj?.id === 'string' ? respObj.id : null);

        void this.persistAudit({
          businessId: req.tenant?.id || req.user.activeBusinessId || null,
          companyId: req.activeCompanyId || null,
          storeId: req.activeStoreId || req.user.activeStoreId || null,
          actorUserId: req.user.id,
          actorRole,
          action: classified.action,
          entityType: classified.entityType,
          entityId,
          reason: classified.summary,
          ipAddress,
          userAgent,
        });
      }),
    );
  }

  private async persistAudit(data: {
    businessId: string | null;
    companyId: string | null;
    storeId: string | null;
    actorUserId: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string | null;
    reason: string;
    ipAddress: string;
    userAgent: string | null;
  }) {
    try {
      if (typeof this.prisma.auditLog?.create !== 'function') return;
      let targetBusinessId = data.businessId;
      if (!targetBusinessId) {
        const firstBiz = await this.prisma.business.findFirst({ select: { id: true } });
        targetBusinessId = firstBiz?.id ?? null;
      }
      if (!targetBusinessId) return;

      let resolvedCompanyId = data.companyId;
      if (!resolvedCompanyId) {
        const comp = await this.prisma.company.findUnique({
          where: { businessId: targetBusinessId },
          select: { id: true },
        });
        resolvedCompanyId = comp?.id ?? null;
      }

      await this.prisma.auditLog.create({
        data: {
          businessId: targetBusinessId,
          companyId: resolvedCompanyId,
          storeId: data.storeId,
          actorUserId: data.actorUserId,
          actorRole: data.actorRole,
          action: data.action,
          entityType: data.entityType,
          entityId: data.entityId,
          reason: data.reason,
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        },
      });

      this.realtimeEvents?.emit({
        type: 'audit:created',
        businessId: targetBusinessId,
        companyId: resolvedCompanyId,
        storeId: data.storeId,
        scopes: ['audit', 'super-admin'],
      });
    } catch {
      // Never fail user mutations if audit logging hits a transient issue
    }
  }
}
