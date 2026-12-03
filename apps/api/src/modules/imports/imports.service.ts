import 'multer';
import { Readable } from 'node:stream';
import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { InventoryService } from '@/modules/inventory/inventory.service';
import { round, toNumber } from '@/common/utils';

export type ImportKind = 'products' | 'inventory';

interface ParsedRow {
  rowNumber: number;
  values: Record<string, string>;
  errors: string[];
  valid: boolean;
}

export interface ImportPreview {
  kind: ImportKind;
  fileName: string;
  columns: string[];
  totalRows: number;
  validRows: number;
  failedRows: number;
  skippedRows: number;
  rows: Array<{ rowNumber: number; values: Record<string, string>; errors: string[]; valid: boolean }>;
  errorReportCsv: string;
}

export interface ImportSummary {
  kind: ImportKind;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  skippedRows: number;
  errors: Array<{ row: number; message: string }>;
  errorReportCsv: string;
}

const PRODUCT_COLUMNS = ['sku', 'name', 'barcode', 'brand', 'categoryCode', 'unitOfMeasure', 'averageCost', 'sellingPrice', 'minStock', 'targetStock', 'description'];
const INVENTORY_COLUMNS = ['sku', 'branchCode', 'quantity', 'averageCost', 'notes'];

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  async parse(file: Express.Multer.File | undefined, kind: ImportKind): Promise<{ columns: string[]; rows: ParsedRow[] }> {
    if (!file) throw new BadRequestException('File wajib diunggah');
    const allowed = /\.(xlsx|csv)$/i.test(file.originalname);
    if (!allowed && !['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(file.mimetype)) {
      throw new BadRequestException('Format harus XLSX atau CSV');
    }
    if (file.size > 10 * 1024 * 1024) throw new BadRequestException('Ukuran file maksimal 10 MB');

    const workbook = new ExcelJS.Workbook();
    if (/\.csv$/i.test(file.originalname) || file.mimetype === 'text/csv') {
      await workbook.csv.read(Readable.from(file.buffer));
    } else {
      await workbook.xlsx.load(file.buffer);
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new BadRequestException('Lembar kerja tidak ditemukan');

    const headers: string[] = [];
    sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
      headers[colNumber - 1] = String(cell.value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '');
    });
    const expected = kind === 'products' ? PRODUCT_COLUMNS : INVENTORY_COLUMNS;
    const missing = expected.filter((column) => !headers.includes(column.toLowerCase()));
    if (missing.length) {
      throw new BadRequestException(`Kolom wajib tidak ditemukan: ${missing.join(', ')}`);
    }

    const rows: ParsedRow[] = [];
    sheet.eachRow((sheetRow, rowNumber) => {
      if (rowNumber === 1) return;
      const values: Record<string, string> = {};
      headers.forEach((header, index) => {
        if (!header) return;
        const canonical = expected.find((column) => column.toLowerCase() === header);
        if (!canonical) return;
        const value = sheetRow.getCell(index + 1).value;
        values[canonical] = this.cellToString(value);
      });
      if (Object.values(values).every((value) => value.trim() === '')) return;
      rows.push({ rowNumber, values, errors: [], valid: true });
    });
    if (!rows.length) throw new BadRequestException('Tidak ada baris data untuk diimpor');
    return { columns: headers.filter(Boolean), rows };
  }

  async preview(file: Express.Multer.File | undefined, kind: ImportKind): Promise<ImportPreview> {
    const parsed = await this.parse(file, kind);
    await this.validate(parsed.rows, kind);
    const validRows = parsed.rows.filter((row) => row.valid).length;
    return {
      kind,
      fileName: file?.originalname ?? 'unknown',
      columns: parsed.columns,
      totalRows: parsed.rows.length,
      validRows,
      failedRows: parsed.rows.length - validRows,
      skippedRows: 0,
      rows: parsed.rows.map((row) => ({ ...row })),
      errorReportCsv: this.errorReport(parsed.rows),
    };
  }

  async commit(file: Express.Multer.File | undefined, kind: ImportKind, userId: string): Promise<ImportSummary> {
    const parsed = await this.parse(file, kind);
    await this.validate(parsed.rows, kind);
    const valid = parsed.rows.filter((row) => row.valid);
    const failed = parsed.rows.filter((row) => !row.valid);
    let successfulRows = 0;
    const runtimeErrors: Array<{ row: number; message: string }> = [];

    if (kind === 'products') {
      const categories = new Map(
        (await this.prisma.category.findMany({ select: { id: true, code: true } })).map((c) => [c.code, c.id]),
      );
      for (const row of valid) {
        try {
          const sku = row.values.sku!.toUpperCase();
          const categoryId = categories.get(row.values.categoryCode!.toUpperCase());
          if (!categoryId) throw new Error(`Kategori ${row.values.categoryCode} tidak ditemukan`);
          const data = {
            sku,
            name: row.values.name!,
            barcode: row.values.barcode || null,
            brand: row.values.brand || null,
            categoryId,
            unitOfMeasure: row.values.unitOfMeasure || 'pcs',
            averageCost: this.numberOf(row.values.averageCost),
            sellingPrice: row.values.sellingPrice ? this.numberOf(row.values.sellingPrice) : null,
            minStock: this.numberOf(row.values.minStock),
            targetStock: this.numberOf(row.values.targetStock),
            description: row.values.description || null,
          };
          await this.prisma.product.upsert({ where: { sku }, create: data, update: data });
          successfulRows += 1;
        } catch (error) {
          runtimeErrors.push({ row: row.rowNumber, message: error instanceof Error ? error.message : 'Gagal menyimpan' });
        }
      }
    } else {
      const products = new Map(
        (await this.prisma.product.findMany({ select: { id: true, sku: true }, take: 20_000 })).map((p) => [p.sku, p.id]),
      );
      const branches = new Map(
        (await this.prisma.branch.findMany({ select: { id: true, code: true } })).map((b) => [b.code, b.id]),
      );
      for (const row of valid) {
        try {
          const productId = products.get(row.values.sku!.toUpperCase());
          const branchId = branches.get(row.values.branchCode!.toUpperCase());
          if (!productId) throw new Error(`Produk ${row.values.sku} tidak ditemukan`);
          if (!branchId) throw new Error(`Cabang ${row.values.branchCode} tidak ditemukan`);
          const quantity = this.numberOf(row.values.quantity);
          await this.prisma.withTransaction(async (tx) => {
            const balance = await tx.stockBalance.findUnique({ where: { branchId_productId: { branchId, productId } } });
            const delta = round(quantity - toNumber(balance?.quantity));
            if (delta === 0) return;
            await this.inventory.recordMovement(tx, {
              productId,
              branchId,
              type: 'STOCK_ADJUSTMENT',
              quantity: delta,
              unitCost: row.values.averageCost ? this.numberOf(row.values.averageCost) : toNumber(balance?.averageCost),
              referenceNumber: 'IMPORT',
              notes: `Impor stok: ${row.values.notes ?? ''}`.trim(),
              userId,
            });
          });
          successfulRows += 1;
        } catch (error) {
          runtimeErrors.push({ row: row.rowNumber, message: error instanceof Error ? error.message : 'Gagal menyimpan' });
        }
      }
    }

    const errors = [
      ...failed.map((row) => ({ row: row.rowNumber, message: row.errors.join('; ') })),
      ...runtimeErrors,
    ];
    await this.audit.log({
      action: 'IMPORT',
      entityType: kind === 'products' ? 'Product' : 'StockBalance',
      newValues: { totalRows: parsed.rows.length, successfulRows, failedRows: failed.length + runtimeErrors.length },
    });
    return {
      kind,
      totalRows: parsed.rows.length,
      successfulRows,
      failedRows: failed.length + runtimeErrors.length,
      skippedRows: 0,
      errors,
      errorReportCsv: this.errorReportCsv(errors),
    };
  }

  templates(): Array<{ kind: ImportKind; fileName: string; columns: string[]; example: string[] }> {
    return [
      { kind: 'products', fileName: 'template-produk.csv', columns: PRODUCT_COLUMNS, example: ['PRD-9001', 'Produk Contoh', '', 'Contoh', 'UMUM', 'pcs', '10000', '15000', '20', '100', 'Deskripsi singkat'] },
      { kind: 'inventory', fileName: 'template-stok.csv', columns: INVENTORY_COLUMNS, example: ['PRD-9001', 'JKT-01', '50', '10000', 'Stok awal'] },
    ];
  }

  async templateBuffer(kind: ImportKind): Promise<Buffer> {
    const template = this.templates().find((item) => item.kind === kind);
    if (!template) throw new BadRequestException('Template tidak ditemukan');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Template');
    sheet.addRow(template.columns);
    sheet.addRow(template.example);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((column) => {
      column.width = 18;
    });
    return (await workbook.xlsx.writeBuffer()) as Buffer;
  }

  private async validate(rows: ParsedRow[], kind: ImportKind): Promise<void> {
    const seen = new Set<string>();
    const [categories, branches, products] = await this.prisma.$transaction([
      this.prisma.category.findMany({ select: { code: true } }),
      this.prisma.branch.findMany({ select: { code: true } }),
      this.prisma.product.findMany({ select: { sku: true }, take: 20_000 }),
    ]);
    const categoryCodes = new Set(categories.map((c) => c.code));
    const branchCodes = new Set(branches.map((b) => b.code));
    const productSkus = new Set(products.map((p) => p.sku));
    for (const row of rows) {
      const v = row.values;
      if (kind === 'products') {
        if (!v.sku) row.errors.push('SKU wajib diisi');
        if (!v.name) row.errors.push('Nama produk wajib diisi');
        if (!v.categoryCode) row.errors.push('categoryCode wajib diisi');
        if (v.sku && seen.has(v.sku.toUpperCase())) row.errors.push('SKU duplikat dalam file');
        if (v.sku) seen.add(v.sku.toUpperCase());
        if (v.categoryCode && !categoryCodes.has(v.categoryCode.toUpperCase())) row.errors.push(`Kategori ${v.categoryCode} tidak ditemukan`);
        for (const field of ['averageCost', 'sellingPrice', 'minStock', 'targetStock'] as const) {
          if (v[field] && Number.isNaN(this.numberOf(v[field]))) row.errors.push(`${field} bukan angka`);
        }
      } else {
        if (!v.sku) row.errors.push('SKU wajib diisi');
        if (!v.branchCode) row.errors.push('branchCode wajib diisi');
        if (!v.quantity || Number.isNaN(this.numberOf(v.quantity))) row.errors.push('quantity wajib berupa angka');
        else if (this.numberOf(v.quantity) < 0) row.errors.push('quantity tidak boleh negatif');
        if (v.sku && !productSkus.has(v.sku.toUpperCase())) row.errors.push(`Produk ${v.sku} tidak ditemukan`);
        if (v.branchCode && !branchCodes.has(v.branchCode.toUpperCase())) row.errors.push(`Cabang ${v.branchCode} tidak ditemukan`);
        if (v.averageCost && Number.isNaN(this.numberOf(v.averageCost))) row.errors.push('averageCost bukan angka');
      }
      row.valid = row.errors.length === 0;
    }
  }

  private cellToString(value: ExcelJS.CellValue): string {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'object') {
      if ('text' in value) return String((value as { text: unknown }).text ?? '');
      if ('result' in value) return String((value as { result: unknown }).result ?? '');
      if (Array.isArray(value)) return value.map((item) => this.cellToString(item as ExcelJS.CellValue)).join('');
      return '';
    }
    return String(value);
  }

  private numberOf(value: string | undefined): number {
    if (!value) return 0;
    const cleaned = String(value).replace(/[^\d.-]/g, '');
    if (!/^-?\d*\.?\d+$/.test(cleaned)) return Number.NaN;
    return Number(cleaned);
  }

  private errorReport(rows: ParsedRow[]): string {
    return this.errorReportCsv(
      rows.filter((row) => !row.valid).map((row) => ({ row: row.rowNumber, message: row.errors.join('; ') })),
    );
  }

  private errorReportCsv(errors: Array<{ row: number; message: string }>): string {
    return ['baris,kesalahan', ...errors.map((e) => `${e.row},${this.escapeCsv(e.message)}`)].join('\r\n');
  }

  private escapeCsv(value: string): string {
    return `"${value.replace(/"/g, '""')}"`;
  }
}
