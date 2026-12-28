import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppPrismaService } from '../../common/services/prisma.service';

export interface FbrBusinessConfig {
  id: string;
  name: string;
  ntn?: string | null;
  strn?: string | null;
  fbrPosId?: string | null;
  fbrApiUrl?: string | null;
  fbrToken?: string | null;
  defaultTaxRate?: Prisma.Decimal | number | string | null;
  isFbrEnabled?: boolean;
}

export interface FbrItemInput {
  itemCode: string;
  itemName: string;
  pctCode?: string | null;
  quantity: number;
  unitPrice: Prisma.Decimal;
  lineSubtotal: Prisma.Decimal;
  lineDiscount: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
}

export interface FbrPosInvoiceItemPayload {
  ItemCode: string;
  ItemName: string;
  Quantity: number;
  PCTCode: string;
  TaxRate: number;
  SaleValue: number;
  TotalAmount: number;
  TaxCharged: number;
  Discount: number;
  FurtherTax: number;
  InvoiceType: number;
  RefUSIN: string | null;
}

export interface FbrPosInvoicePayload {
  InvoiceNumber: string;
  POSID: number;
  USIN: string;
  DateTime: string;
  BuyerNTN: string;
  BuyerCNIC: string;
  BuyerName: string;
  BuyerPhoneNumber: string;
  TotalBillAmount: number;
  TotalQuantity: number;
  TotalSaleValue: number;
  TotalTaxCharged: number;
  Discount: number;
  FurtherTax: number;
  PaymentMode: number;
  InvoiceType: number;
  Items: FbrPosInvoiceItemPayload[];
}

export interface FbrFiscalizationResult {
  fbrInvoiceNumber: string | null;
  fbrQrData: string | null;
  fbrStatus: string;
  fbrSyncStatus: 'NOT_APPLICABLE' | 'SYNCED' | 'FISCALIZED_LOCAL' | 'PENDING_RETRY' | 'FAILED';
  fbrPayload: FbrPosInvoicePayload | null;
  fbrError: string | null;
  fbrSyncedAt: Date | null;
}

/**
 * Formats a Date into Asia/Karachi local datetime string required by FBR POS IMS (`YYYY-MM-DD HH:mm:ss`).
 */
function formatKarachiDateTime(date = new Date()): string {
  const karachiOffsetMs = 5 * 60 * 60 * 1000;
  const shifted = new Date(date.getTime() + karachiOffsetMs);
  return shifted.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Maps Dharix payment methods to official FBR POS PaymentMode codes:
 * 1 = Cash, 2 = Card, 5 = Mixed/Split, 6 = Cheque / Bank / Mobile Wallet
 */
function mapPaymentModeToFbrCode(paymentMethod: string): number {
  switch (paymentMethod.toLowerCase()) {
    case 'cash':
      return 1;
    case 'card':
      return 2;
    case 'split':
      return 5;
    case 'bank':
    case 'easypaisa':
    case 'jazzcash':
    case 'credit':
    default:
      return 6;
  }
}

@Injectable()
export class FbrFiscalService {
  private readonly logger = new Logger(FbrFiscalService.name);

  constructor(private readonly prisma: AppPrismaService) {}

  /**
   * Computes GST tax per line item and totals, respecting per-product taxRate
   * with fallback to checkout override taxRate or business defaultTaxRate.
   */
  computeGstBreakdown(params: {
    lines: Array<{
      productId: string;
      sku: string;
      name: string;
      pctCode?: string | null;
      productTaxRate?: Prisma.Decimal | number | string | null;
      quantity: number;
      unitPrice: Prisma.Decimal;
      lineTotal: Prisma.Decimal;
    }>;
    discount: Prisma.Decimal;
    overrideTaxRate?: number;
    businessDefaultTaxRate?: Prisma.Decimal | number | string | null;
  }) {
    const subtotal = params.lines.reduce((sum, line) => sum.add(line.lineTotal), new Prisma.Decimal(0));
    const defaultRate =
      params.overrideTaxRate !== undefined
        ? new Prisma.Decimal(params.overrideTaxRate)
        : params.businessDefaultTaxRate !== null && params.businessDefaultTaxRate !== undefined
          ? new Prisma.Decimal(params.businessDefaultTaxRate)
          : new Prisma.Decimal(0);

    let totalTax = new Prisma.Decimal(0);

    const itemTaxes = params.lines.map((line) => {
      const productRate =
        line.productTaxRate !== null && line.productTaxRate !== undefined
          ? new Prisma.Decimal(line.productTaxRate)
          : new Prisma.Decimal(0);

      const effectiveRate =
        params.overrideTaxRate !== undefined
          ? defaultRate
          : productRate.gt(0)
            ? productRate
            : defaultRate;

      const lineDiscount =
        subtotal.gt(0) && params.discount.gt(0)
          ? params.discount.mul(line.lineTotal).div(subtotal).toDecimalPlaces(2)
          : new Prisma.Decimal(0);

      const taxableLineValue = Prisma.Decimal.max(line.lineTotal.sub(lineDiscount), new Prisma.Decimal(0));
      const lineTax = effectiveRate.gt(0)
        ? taxableLineValue.mul(effectiveRate).div(100).toDecimalPlaces(2)
        : new Prisma.Decimal(0);

      totalTax = totalTax.add(lineTax);

      return {
        productId: line.productId,
        pctCode: line.pctCode || '00000000',
        taxRate: effectiveRate,
        lineDiscount,
        taxableLineValue,
        taxAmount: lineTax,
      };
    });

    const netTaxableBase = Prisma.Decimal.max(subtotal.sub(params.discount), new Prisma.Decimal(0));
    const grandTotal = netTaxableBase.add(totalTax).toDecimalPlaces(2);

    return {
      subtotal,
      netTaxableBase,
      totalTax: totalTax.toDecimalPlaces(2),
      grandTotal,
      itemTaxes,
    };
  }

  /**
   * Formats the official FBR POS IMS Invoice JSON payload.
   */
  buildFbrPayload(params: {
    business: FbrBusinessConfig;
    saleNumber: string;
    customer?: { name?: string | null; phone?: string | null } | null;
    items: FbrItemInput[];
    subtotal: Prisma.Decimal;
    discount: Prisma.Decimal;
    taxAmount: Prisma.Decimal;
    total: Prisma.Decimal;
    paymentMethod: string;
    invoiceType?: number;
  }): FbrPosInvoicePayload {
    const posIdNum = Number(String(params.business.fbrPosId ?? '78601').replace(/\D/g, '')) || 78601;
    const totalQuantity = params.items.reduce((sum, item) => sum + item.quantity, 0);
    const saleValue = Prisma.Decimal.max(params.subtotal.sub(params.discount), new Prisma.Decimal(0));
    const invoiceType = params.invoiceType ?? 1;

    return {
      InvoiceNumber: '',
      POSID: posIdNum,
      USIN: params.saleNumber,
      DateTime: formatKarachiDateTime(),
      BuyerNTN: '',
      BuyerCNIC: '',
      BuyerName: params.customer?.name ?? 'Walk-in Customer',
      BuyerPhoneNumber: params.customer?.phone ?? '',
      TotalBillAmount: params.total.toNumber(),
      TotalQuantity: totalQuantity,
      TotalSaleValue: saleValue.toNumber(),
      TotalTaxCharged: params.taxAmount.toNumber(),
      Discount: params.discount.toNumber(),
      FurtherTax: 0,
      PaymentMode: mapPaymentModeToFbrCode(params.paymentMethod),
      InvoiceType: invoiceType,
      Items: params.items.map((item) => {
        const netSaleValue = Prisma.Decimal.max(item.lineSubtotal.sub(item.lineDiscount), new Prisma.Decimal(0));
        return {
          ItemCode: item.itemCode,
          ItemName: item.itemName,
          Quantity: item.quantity,
          PCTCode: item.pctCode || '00000000',
          TaxRate: item.taxRate.toNumber(),
          SaleValue: netSaleValue.toNumber(),
          TotalAmount: netSaleValue.add(item.taxAmount).toNumber(),
          TaxCharged: item.taxAmount.toNumber(),
          Discount: item.lineDiscount.toNumber(),
          FurtherTax: 0,
          InvoiceType: invoiceType,
          RefUSIN: null,
        };
      }),
    };
  }

  /**
   * Builds the FBR QR code verification string printed on 80mm thermal receipts.
   */
  buildQrData(params: {
    posId: string;
    saleNumber: string;
    fbrInvoiceNumber: string;
    total: Prisma.Decimal | number;
    taxAmount: Prisma.Decimal | number;
    ntn?: string | null;
  }): string {
    const totalVal = typeof params.total === 'number' ? params.total.toFixed(2) : params.total.toFixed(2);
    const taxVal = typeof params.taxAmount === 'number' ? params.taxAmount.toFixed(2) : params.taxAmount.toFixed(2);
    return `POSID:${params.posId}|USIN:${params.saleNumber}|DateTime:${new Date().toISOString()}|Total:${totalVal}|Tax:${taxVal}|InvoiceNo:${params.fbrInvoiceNumber}|NTN:${params.ntn || 'N/A'}`;
  }

  /**
   * Submits an invoice payload to the configured FBR POS IMS endpoint.
   * Gracefully falls back to `PENDING_RETRY` queue if the remote FBR API is offline/unreachable.
   */
  async fiscalizeSale(params: {
    business: FbrBusinessConfig | null;
    saleNumber: string;
    customer?: { name?: string | null; phone?: string | null } | null;
    items: FbrItemInput[];
    subtotal: Prisma.Decimal;
    discount: Prisma.Decimal;
    taxAmount: Prisma.Decimal;
    total: Prisma.Decimal;
    paymentMethod: string;
  }): Promise<FbrFiscalizationResult> {
    const { business } = params;
    if (!business || (!business.isFbrEnabled && !business.fbrPosId)) {
      return {
        fbrInvoiceNumber: null,
        fbrQrData: null,
        fbrStatus: 'NOT_FISCALIZED',
        fbrSyncStatus: 'NOT_APPLICABLE',
        fbrPayload: null,
        fbrError: null,
        fbrSyncedAt: null,
      };
    }

    const posId = business.fbrPosId || '78601';
    const payload = this.buildFbrPayload({
      business,
      saleNumber: params.saleNumber,
      customer: params.customer,
      items: params.items,
      subtotal: params.subtotal,
      discount: params.discount,
      taxAmount: params.taxAmount,
      total: params.total,
      paymentMethod: params.paymentMethod,
    });

    const timestampPart = Date.now().toString().slice(-6);
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const provisionalInvoiceNumber = `${posId}${timestampPart}${randomSuffix}`;

    // If a live FBR IMS URL is configured, attempt real-time fiscalization with timeout + graceful retry queue
    if (business.fbrApiUrl?.trim()) {
      const dispatch = await this.dispatchToFbrApi(business.fbrApiUrl.trim(), business.fbrToken, payload);
      if (dispatch.ok && dispatch.invoiceNumber) {
        return {
          fbrInvoiceNumber: dispatch.invoiceNumber,
          fbrQrData: this.buildQrData({
            posId,
            saleNumber: params.saleNumber,
            fbrInvoiceNumber: dispatch.invoiceNumber,
            total: params.total,
            taxAmount: params.taxAmount,
            ntn: business.ntn,
          }),
          fbrStatus: 'FISCALIZED',
          fbrSyncStatus: 'SYNCED',
          fbrPayload: { ...payload, InvoiceNumber: dispatch.invoiceNumber },
          fbrError: null,
          fbrSyncedAt: new Date(),
        };
      }

      // Graceful offline/retry queue: checkout succeeds and invoice is queued for FBR retry
      this.logger.warn(`FBR IMS unreachable for ${params.saleNumber}, queuing for retry: ${dispatch.error}`);
      return {
        fbrInvoiceNumber: provisionalInvoiceNumber,
        fbrQrData: this.buildQrData({
          posId,
          saleNumber: params.saleNumber,
          fbrInvoiceNumber: provisionalInvoiceNumber,
          total: params.total,
          taxAmount: params.taxAmount,
          ntn: business.ntn,
        }),
        fbrStatus: 'PENDING_SYNC',
        fbrSyncStatus: 'PENDING_RETRY',
        fbrPayload: payload,
        fbrError: dispatch.error ?? 'FBR IMS connection failed; queued for retry',
        fbrSyncedAt: null,
      };
    }

    // Local / Sandbox fiscalization mode (POS ID enabled without external live URL)
    return {
      fbrInvoiceNumber: provisionalInvoiceNumber,
      fbrQrData: this.buildQrData({
        posId,
        saleNumber: params.saleNumber,
        fbrInvoiceNumber: provisionalInvoiceNumber,
        total: params.total,
        taxAmount: params.taxAmount,
        ntn: business.ntn,
      }),
      fbrStatus: 'FISCALIZED',
      fbrSyncStatus: 'FISCALIZED_LOCAL',
      fbrPayload: { ...payload, InvoiceNumber: provisionalInvoiceNumber },
      fbrError: null,
      fbrSyncedAt: new Date(),
    };
  }

  /**
   * Retries fiscalization for a single queued or failed sale.
   */
  async retrySaleFiscalization(businessId: string, saleId: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, businessId },
      include: {
        business: true,
        customer: true,
        items: true,
      },
    });

    if (!sale) {
      throw new NotFoundException('Sale not found');
    }

    const posId = sale.business.fbrPosId || '78601';
    const existingPayload =
      sale.fbrPayload && typeof sale.fbrPayload === 'object'
        ? (sale.fbrPayload as unknown as FbrPosInvoicePayload)
        : this.buildFbrPayload({
            business: sale.business,
            saleNumber: sale.saleNumber,
            customer: sale.customer,
            items: sale.items.map((item) => ({
              itemCode: item.sku,
              itemName: item.productName,
              pctCode: item.pctCode,
              quantity: item.quantity,
              unitPrice: new Prisma.Decimal(item.unitPrice),
              lineSubtotal: new Prisma.Decimal(item.lineTotal),
              lineDiscount: new Prisma.Decimal(0),
              taxRate: new Prisma.Decimal(item.taxRate ?? 0),
              taxAmount: new Prisma.Decimal(item.taxAmount ?? 0),
            })),
            subtotal: new Prisma.Decimal(sale.subtotal),
            discount: new Prisma.Decimal(sale.discount),
            taxAmount: new Prisma.Decimal(sale.taxAmount),
            total: new Prisma.Decimal(sale.total),
            paymentMethod: sale.paymentMethod,
          });

    if (sale.business.fbrApiUrl?.trim()) {
      const dispatch = await this.dispatchToFbrApi(sale.business.fbrApiUrl.trim(), sale.business.fbrToken, existingPayload);
      if (dispatch.ok && dispatch.invoiceNumber) {
        const qrData = this.buildQrData({
          posId,
          saleNumber: sale.saleNumber,
          fbrInvoiceNumber: dispatch.invoiceNumber,
          total: new Prisma.Decimal(sale.total),
          taxAmount: new Prisma.Decimal(sale.taxAmount),
          ntn: sale.business.ntn,
        });
        return this.prisma.sale.update({
          where: { id: sale.id },
          data: {
            fbrInvoiceNumber: dispatch.invoiceNumber,
            fbrQrData: qrData,
            fbrStatus: 'FISCALIZED',
            fbrSyncStatus: 'SYNCED',
            fbrPayload: { ...existingPayload, InvoiceNumber: dispatch.invoiceNumber } as unknown as Prisma.InputJsonValue,
            fbrError: null,
            fbrSyncedAt: new Date(),
          },
          include: { items: true, payments: true, customer: true, business: true, createdBy: { select: { id: true, name: true, email: true } } },
        });
      }

      return this.prisma.sale.update({
        where: { id: sale.id },
        data: {
          fbrSyncStatus: 'PENDING_RETRY',
          fbrError: dispatch.error ?? 'Retry failed',
        },
        include: { items: true, payments: true, customer: true, business: true, createdBy: { select: { id: true, name: true, email: true } } },
      });
    }

    // No external FBR API URL configured: mark local fiscalization complete
    const invoiceNum = sale.fbrInvoiceNumber || `${posId}${Date.now().toString().slice(-6)}${Math.floor(1000 + Math.random() * 9000)}`;
    const qrData = this.buildQrData({
      posId,
      saleNumber: sale.saleNumber,
      fbrInvoiceNumber: invoiceNum,
      total: new Prisma.Decimal(sale.total),
      taxAmount: new Prisma.Decimal(sale.taxAmount),
      ntn: sale.business.ntn,
    });

    return this.prisma.sale.update({
      where: { id: sale.id },
      data: {
        fbrInvoiceNumber: invoiceNum,
        fbrQrData: qrData,
        fbrStatus: 'FISCALIZED',
        fbrSyncStatus: 'FISCALIZED_LOCAL',
        fbrPayload: { ...existingPayload, InvoiceNumber: invoiceNum } as unknown as Prisma.InputJsonValue,
        fbrError: null,
        fbrSyncedAt: new Date(),
      },
      include: { items: true, payments: true, customer: true, business: true, createdBy: { select: { id: true, name: true, email: true } } },
    });
  }

  /**
   * Flushes all sales with `fbrSyncStatus = 'PENDING_RETRY'` for the tenant.
   */
  async syncPendingInvoices(businessId: string) {
    const pendingSales = await this.prisma.sale.findMany({
      where: { businessId, fbrSyncStatus: 'PENDING_RETRY' },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    let synced = 0;
    let failed = 0;

    for (const sale of pendingSales) {
      const updated = await this.retrySaleFiscalization(businessId, sale.id);
      if (updated.fbrSyncStatus === 'SYNCED' || updated.fbrSyncStatus === 'FISCALIZED_LOCAL') {
        synced += 1;
      } else {
        failed += 1;
      }
    }

    return {
      processed: pendingSales.length,
      synced,
      failed,
    };
  }

  private async dispatchToFbrApi(
    apiUrl: string,
    token: string | null | undefined,
    payload: FbrPosInvoicePayload,
  ): Promise<{ ok: boolean; invoiceNumber?: string; error?: string }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        return { ok: false, error: `FBR HTTP ${response.status}` };
      }

      const body = (await response.json().catch(() => null)) as { InvoiceNumber?: string; Code?: string; Response?: string } | null;
      if (body?.InvoiceNumber) {
        return { ok: true, invoiceNumber: String(body.InvoiceNumber) };
      }
      return { ok: false, error: body?.Response || 'FBR API did not return an InvoiceNumber' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Network error calling FBR IMS';
      return { ok: false, error: message };
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
