'use client';

import { useMutation } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  resources,
  type BulkImportResult,
  type BulkImportRowPayload,
  type Product,
} from '@/lib/resources';

interface ParsedPreviewRow {
  excelRow: number;
  payload: BulkImportRowPayload;
  errors: string[];
  isDuplicate: boolean;
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  for (const key of Object.keys(row)) {
    const norm = normalizeHeader(key);
    if (candidates.includes(norm)) {
      const val = row[key];
      return val === undefined || val === null ? '' : String(val).trim();
    }
  }
  return '';
}

function parseYesNo(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  return ['yes', 'y', 'true', '1', 'imei', 'serial'].includes(clean);
}

export function ExcelImportModal({
  existingProducts,
  onClose,
  onImported,
}: {
  existingProducts: Product[];
  onClose: () => void;
  onImported: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedPreviewRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [duplicateStrategy, setDuplicateStrategy] = useState<'SKIP' | 'UPDATE'>('SKIP');
  const [commitResult, setCommitResult] = useState<BulkImportResult | null>(null);

  const existingSkuSet = new Set(existingProducts.map((p) => p.sku.trim().toLowerCase()));
  const existingBarcodeSet = new Set(
    existingProducts.map((p) => (p.barcode || '').trim().toLowerCase()).filter(Boolean),
  );

  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();

    const sampleRows = [
      {
        'Item Name*': 'iPhone 17 Pro Max 256GB',
        'Department*': 'iPhones',
        'Collection*': '17 Series',
        Subcategory: 'Pro Max',
        'Retail Price*': 449999,
        'Cost Price': 415000,
        'SKU / Barcode': 'IP17-PM-256',
        'GST %': 18,
        'Requires Serial (YES/NO)': 'YES',
        'Opening Stock': 5,
        Description: 'PTA-Approved 256GB Titanium',
      },
      {
        'Item Name*': 'iPhone 18 Pro 512GB',
        'Department*': 'iPhones',
        'Collection*': '18 Series',
        Subcategory: 'Pro',
        'Retail Price*': 499999,
        'Cost Price': 465000,
        'SKU / Barcode': 'IP18-P-512',
        'GST %': 18,
        'Requires Serial (YES/NO)': 'YES',
        'Opening Stock': 4,
        Description: 'Official Brand Warranty 512GB',
      },
      {
        'Item Name*': '20W USB-C Power Adapter',
        'Department*': 'Accessories',
        'Collection*': 'Chargers & Power Adapters',
        Subcategory: '20W USB-C Adapters',
        'Retail Price*': 5500,
        'Cost Price': 3900,
        'SKU / Barcode': 'ACC-USBC-20W',
        'GST %': 18,
        'Requires Serial (YES/NO)': 'NO',
        'Opening Stock': 30,
        Description: 'Original PD Fast Charging Adapter',
      },
    ];

    const itemsSheet = XLSX.utils.json_to_sheet(sampleRows);
    itemsSheet['!cols'] = [
      { wch: 28 },
      { wch: 18 },
      { wch: 26 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 18 },
      { wch: 10 },
      { wch: 24 },
      { wch: 15 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, itemsSheet, 'Items_Upload');

    const rulesRows = [
      { Rule: 'Compulsory Fields (*)', Details: 'Item Name*, Department*, Collection*, and Retail Price* (> 0) are strictly required for every row.' },
      { Rule: 'Auto-Creation of Hierarchy', Details: 'New Departments, Collections, and Subcategories in your Excel sheet are automatically created and matched case-insensitively (e.g. "iphones" matches "iPhones").' },
      { Rule: 'Auto SKU & Barcode', Details: 'If SKU / Barcode is left blank, Dharix automatically generates a unique SKU and GS1 EAN-13 barcode.' },
      { Rule: 'Requires Serial / IMEI', Details: 'Enter YES for smartphones/laptops requiring IMEI capture at POS checkout, or NO for standard retail items.' },
      { Rule: 'Duplicate Handling', Details: 'During upload preview, choose whether duplicate SKU/Barcode rows should Skip or Update existing prices & stock.' },
      { Rule: 'Maximum Batch Size', Details: 'Up to 1,000 items per upload. All valid rows are committed atomically for your active branch.' },
    ];
    const rulesSheet = XLSX.utils.json_to_sheet(rulesRows);
    rulesSheet['!cols'] = [{ wch: 28 }, { wch: 90 }];
    XLSX.utils.book_append_sheet(wb, rulesSheet, 'Instructions_&_Rules');

    XLSX.writeFile(wb, 'Dharix_Items_Import_Template.xlsx');
  };

  const handleDownloadCsvTemplate = () => {
    const headers = [
      'Item Name*',
      'Department*',
      'Collection*',
      'Subcategory',
      'Retail Price*',
      'Cost Price',
      'SKU / Barcode',
      'GST %',
      'Requires Serial (YES/NO)',
      'Opening Stock',
      'Description',
    ];
    const sampleRows = [
      ['iPhone 17 Pro Max 256GB', 'iPhones', '17 Series', 'Pro Max', '449999', '415000', 'IP17-PM-256', '18', 'YES', '5', 'PTA-Approved 256GB Titanium'],
      ['Samsung Galaxy S25 Ultra 256GB', 'Android Smartphones', 'Galaxy S Series', 'Ultra', '379999', '345000', 'SAM-S25U-256', '18', 'YES', '4', 'Official Samsung Warranty'],
      ['20W USB-C Power Adapter', 'Accessories', 'Chargers & Power Adapters', '20W USB-C Adapters', '5500', '3900', 'ACC-USBC-20W', '18', 'NO', '30', 'Original PD Fast Charging Adapter'],
    ];
    const escapeCsv = (val: string) => (/[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val);
    const csvContent =
      '\uFEFF' + [headers.map(escapeCsv).join(','), ...sampleRows.map((row) => row.map(escapeCsv).join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Dharix_Items_Import_Template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileSelected = async (file: File) => {
    setParseError(null);
    setCommitResult(null);
    setFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const targetSheetName =
        workbook.SheetNames.find((n) => n.toLowerCase().includes('item')) || workbook.SheetNames[0];
      if (!targetSheetName) {
        setParseError('No worksheet found in the uploaded file.');
        return;
      }
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[targetSheetName], {
        defval: '',
      });
      if (rawJson.length === 0) {
        setParseError('The uploaded sheet contains no item rows.');
        setPreviewRows([]);
        return;
      }

      const seenInFile = new Set<string>();
      const parsed: ParsedPreviewRow[] = rawJson.map((raw, idx) => {
        const name = getField(raw, ['itemname', 'name', 'productname', 'title']);
        const department = getField(raw, ['department', 'dept']);
        const collection = getField(raw, ['collection', 'series', 'collectionseries']);
        const subcategory = getField(raw, ['subcategory', 'subcat', 'model']);
        const retailRaw = getField(raw, ['retailprice', 'saleprice', 'price', 'retailpricers']);
        const costRaw = getField(raw, ['costprice', 'cost', 'purchaseprice']);
        const skuOrBarcode = getField(raw, ['skubarcode', 'sku', 'barcode', 'code']);
        const taxRaw = getField(raw, ['gst', 'tax', 'taxrate', 'gstpercent']);
        const serialRaw = getField(raw, ['requiresserialyesno', 'requiresserial', 'trackserials', 'imei']);
        const stockRaw = getField(raw, ['openingstock', 'stock', 'initialstock', 'qty', 'quantity']);
        const description = getField(raw, ['description', 'notes', 'details']);

        const salePrice = Number(retailRaw.replace(/,/g, ''));
        const costPrice = costRaw ? Math.max(0, Number(costRaw.replace(/,/g, '')) || 0) : 0;
        const taxRate = taxRaw ? Math.max(0, Number(taxRaw.replace(/%/g, '')) || 0) : 0;
        const openingStock = stockRaw ? Math.max(0, Math.floor(Number(stockRaw.replace(/,/g, '')) || 0)) : 0;
        const requiresSerial = parseYesNo(serialRaw);

        const errors: string[] = [];
        if (!name) errors.push('Missing Item Name*');
        if (!department) errors.push('Missing Department*');
        if (!collection) errors.push('Missing Collection*');
        if (!retailRaw || !Number.isFinite(salePrice) || salePrice <= 0) {
          errors.push('Retail Price* must be > 0');
        }

        const keyNorm = skuOrBarcode.trim().toLowerCase();
        const isDuplicate = Boolean(
          keyNorm && (existingSkuSet.has(keyNorm) || existingBarcodeSet.has(keyNorm) || seenInFile.has(keyNorm)),
        );
        if (keyNorm) seenInFile.add(keyNorm);

        return {
          excelRow: idx + 2,
          payload: {
            name,
            department,
            collection,
            ...(subcategory ? { subcategory } : {}),
            salePrice: Number.isFinite(salePrice) ? salePrice : 0,
            costPrice,
            ...(skuOrBarcode ? { sku: skuOrBarcode, barcode: skuOrBarcode } : {}),
            taxRate,
            requiresSerial,
            openingStock,
            ...(description ? { description } : {}),
          },
          errors,
          isDuplicate,
        };
      });

      setPreviewRows(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse Excel/CSV file');
      setPreviewRows([]);
    }
  };

  const validRows = previewRows.filter((r) => r.errors.length === 0);
  const errorRows = previewRows.filter((r) => r.errors.length > 0);
  const duplicateCount = validRows.filter((r) => r.isDuplicate).length;

  const commitMutation = useMutation({
    mutationFn: () =>
      resources.importProductsBatch({
        duplicateStrategy,
        rows: validRows.map((r) => r.payload),
      }),
    onSuccess: (res) => {
      setCommitResult(res);
      onImported();
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-700 shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-foreground">Bulk Excel Item Definition &amp; Import Wizard</h2>
              <p className="text-[13px] text-muted-foreground">
                Upload `.xlsx`, `.xls`, or `.csv` files — auto-creates missing Departments, Collections &amp; Subcategories.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close Excel Import Modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Step 1: Download Sample Template + Upload */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
              <p className="text-xs font-black uppercase tracking-wider text-primary">
                Step 1 · Download Pre-Formatted Template
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Includes <code className="font-mono text-[13px]">Items_Upload</code> (pre-filled with iPhone 17/18 Series &amp; USB-C Adapter examples) and <code className="font-mono text-[13px]">Instructions_&amp;_Rules</code>.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  data-testid="download-xlsx-template-btn"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-600/40 bg-emerald-600/10 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 transition-all"
                >
                  <Download className="h-4 w-4" />
                  <span>Excel Template (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  data-testid="download-csv-template-btn"
                  className="inline-flex items-center gap-2 rounded-xl border border-blue-600/40 bg-blue-600/10 px-3.5 py-2 text-xs font-bold text-[#1D4ED8] hover:bg-blue-600/20 transition-all"
                >
                  <Download className="h-4 w-4" />
                  <span>CSV Template (.csv)</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-primary/40 bg-primary/5 p-4 flex flex-col justify-between gap-2.5">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-primary">
                  Step 2 · Upload Spreadsheet (.xlsx / .xls / .csv)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {fileName ? `Loaded file: ${fileName}` : 'Compulsory columns: Item Name*, Department*, Collection*, Retail Price*.'}
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelected(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 transition-all"
                >
                  <Upload className="h-4 w-4" />
                  <span>{fileName ? 'Choose Another File' : 'Select Excel / CSV File'}</span>
                </button>
              </div>
            </div>
          </div>

          {parseError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Commit Result Banner */}
          {commitResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-emerald-900">
              <div className="flex items-center gap-2 font-black text-sm">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <span>
                  Import Complete: {commitResult.importedCount} items imported, {commitResult.updatedCount} updated, {commitResult.skippedCount} skipped
                </span>
              </div>
              <p className="text-xs text-emerald-800">
                Auto-created hierarchy: <strong>{commitResult.createdDepartments}</strong> Departments,{' '}
                <strong>{commitResult.createdCollections}</strong> Collections,{' '}
                <strong>{commitResult.createdSubcategories}</strong> Subcategories.
              </p>
            </div>
          )}

          {/* Step 2 Preview Table */}
          {previewRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
                    Valid: {validRows.length}
                  </span>
                  {errorRows.length > 0 && (
                    <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-bold text-rose-800">
                      Errors: {errorRows.length} (will skip)
                    </span>
                  )}
                  {duplicateCount > 0 && (
                    <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-800">
                      Duplicates Detected: {duplicateCount}
                    </span>
                  )}
                </div>

                {duplicateCount > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-muted-foreground">On duplicate SKU/Barcode:</span>
                    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                      <button
                        type="button"
                        onClick={() => setDuplicateStrategy('SKIP')}
                        className={`rounded-md px-2.5 py-1 text-[13px] font-bold ${
                          duplicateStrategy === 'SKIP'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground'
                        }`}
                      >
                        Skip Duplicates
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicateStrategy('UPDATE')}
                        className={`rounded-md px-2.5 py-1 text-[13px] font-bold ${
                          duplicateStrategy === 'UPDATE'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground'
                        }`}
                      >
                        Update Existing Prices/Stock
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-border max-h-[320px]">
                <table className="min-w-full text-left text-xs">
                  <thead className="sticky top-0 bg-muted text-xs font-bold uppercase text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Item Name*</th>
                      <th className="px-3 py-2.5">Department*</th>
                      <th className="px-3 py-2.5">Collection*</th>
                      <th className="px-3 py-2.5">Subcategory</th>
                      <th className="px-3 py-2.5 text-right">Retail (Rs.)*</th>
                      <th className="px-3 py-2.5">SKU / Barcode</th>
                      <th className="px-3 py-2.5 text-center">IMEI</th>
                      <th className="px-3 py-2.5 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {previewRows.map((row) => {
                      const hasError = row.errors.length > 0;
                      return (
                        <tr
                          key={row.excelRow}
                          className={
                            hasError
                              ? 'bg-rose-50/70 dark:bg-rose-950/20'
                              : row.isDuplicate
                                ? 'bg-amber-50/60 dark:bg-amber-950/20'
                                : 'bg-emerald-50/30 dark:bg-emerald-950/10'
                          }
                        >
                          <td className="px-3 py-2 font-mono text-muted-foreground">#{row.excelRow}</td>
                          <td className="px-3 py-2">
                            {hasError ? (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800">
                                {row.errors.join(' · ')}
                              </span>
                            ) : row.isDuplicate ? (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                                Duplicate ({duplicateStrategy === 'UPDATE' ? 'Will Update' : 'Will Skip'})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                                Valid
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-bold text-foreground">{row.payload.name || '—'}</td>
                          <td className="px-3 py-2">{row.payload.department || '—'}</td>
                          <td className="px-3 py-2">{row.payload.collection || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground">{row.payload.subcategory || '—'}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                            {row.payload.salePrice > 0 ? `Rs. ${row.payload.salePrice.toLocaleString()}` : 'Invalid'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[13px] text-muted-foreground">
                            {row.payload.sku || 'Auto-gen'}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {row.payload.requiresSerial ? (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">YES</span>
                            ) : (
                              <span className="text-muted-foreground">NO</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{row.payload.openingStock ?? 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 bg-muted/20">
          <p className="text-[13px] text-muted-foreground">
            {commitMutation.isError
              ? (commitMutation.error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'Import failed. Please verify your rows.'
              : 'All valid items & opening branch stock commit atomically in one transaction.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground hover:bg-muted"
            >
              {commitResult ? 'Done' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={validRows.length === 0 || commitMutation.isPending}
              onClick={() => commitMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {commitMutation.isPending
                  ? 'Importing...'
                  : `Commit ${validRows.length} Valid Item${validRows.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
