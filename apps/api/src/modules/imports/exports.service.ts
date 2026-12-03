import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { MovementsService } from '@/modules/movements/movements.service';
import { InventoryService } from '@/modules/inventory/inventory.service';
import { ProductsService } from '@/modules/products/products.service';
import { PurchaseOrdersService } from '@/modules/purchase-orders/purchase-orders.service';
import { SuppliersService } from '@/modules/suppliers/suppliers.service';

export type ExportKind = 'products' | 'inventory' | 'movements' | 'purchase-orders' | 'suppliers';
export type ExportFormat = 'csv' | 'xlsx';

interface Column {
  key: string;
  header: string;
}

const COLUMNS: Record<ExportKind, Column[]> = {
  products: [
    { key: 'sku', header: 'SKU' },
    { key: 'name', header: 'Nama Produk' },
    { key: 'barcode', header: 'Barcode' },
    { key: 'brand', header: 'Merek' },
    { key: 'categoryCode', header: 'Kode Kategori' },
    { key: 'categoryName', header: 'Kategori' },
    { key: 'unitOfMeasure', header: 'Satuan' },
    { key: 'averageCost', header: 'Harga Beli Rata-rata' },
    { key: 'sellingPrice', header: 'Harga Jual' },
    { key: 'minStock', header: 'Stok Minimum' },
    { key: 'targetStock', header: 'Stok Target' },
    { key: 'status', header: 'Status' },
  ],
  inventory: [
    { key: 'branchCode', header: 'Kode Cabang' },
    { key: 'branchName', header: 'Cabang' },
    { key: 'sku', header: 'SKU' },
    { key: 'productName', header: 'Nama Produk' },
    { key: 'quantity', header: 'Stok' },
    { key: 'available', header: 'Tersedia' },
    { key: 'incoming', header: 'Stok Datang' },
    { key: 'averageCost', header: 'Harga Rata-rata' },
    { key: 'value', header: 'Nilai Stok' },
    { key: 'minStock', header: 'Stok Minimum' },
    { key: 'status', header: 'Status' },
    { key: 'lastMovementAt', header: 'Pergerakan Terakhir' },
  ],
  movements: [
    { key: 'transactionNumber', header: 'No. Transaksi' },
    { key: 'movementDate', header: 'Tanggal' },
    { key: 'movementType', header: 'Jenis' },
    { key: 'branchCode', header: 'Kode Cabang' },
    { key: 'branchName', header: 'Cabang' },
    { key: 'productSku', header: 'SKU' },
    { key: 'productName', header: 'Nama Produk' },
    { key: 'quantity', header: 'Kuantitas' },
    { key: 'previousStock', header: 'Stok Sebelum' },
    { key: 'resultingStock', header: 'Stok Sesudah' },
    { key: 'unitCost', header: 'Harga Satuan' },
    { key: 'referenceNumber', header: 'No. Referensi' },
    { key: 'createdByName', header: 'Dibuat Oleh' },
    { key: 'notes', header: 'Catatan' },
  ],
  'purchase-orders': [
    { key: 'poNumber', header: 'No. PO' },
    { key: 'orderDate', header: 'Tanggal Pesan' },
    { key: 'supplierCode', header: 'Kode Supplier' },
    { key: 'supplierName', header: 'Supplier' },
    { key: 'branchCode', header: 'Kode Cabang' },
    { key: 'branchName', header: 'Cabang' },
    { key: 'status', header: 'Status' },
    { key: 'itemCount', header: 'Jumlah Item' },
    { key: 'subtotal', header: 'Subtotal' },
    { key: 'totalAmount', header: 'Total' },
  ],
  suppliers: [
    { key: 'code', header: 'Kode' },
    { key: 'name', header: 'Nama Supplier' },
    { key: 'contactPerson', header: 'Kontak' },
    { key: 'phone', header: 'Telepon' },
    { key: 'email', header: 'Email' },
    { key: 'address', header: 'Alamat' },
    { key: 'status', header: 'Status' },
    { key: 'productCount', header: 'Jumlah Produk' },
  ],
};

@Injectable()
export class ExportsService {
  constructor(
    private readonly products: ProductsService,
    private readonly inventory: InventoryService,
    private readonly movements: MovementsService,
    private readonly purchaseOrders: PurchaseOrdersService,
    private readonly suppliers: SuppliersService,
  ) {}

  async export(
    kind: ExportKind,
    format: ExportFormat,
    query: Record<string, string>,
    user: AuthenticatedUser,
  ): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    if (!COLUMNS[kind]) throw new BadRequestException('Jenis ekspor tidak dikenal');
    const rows = await this.loadRows(kind, query, user);
    const columns = COLUMNS[kind]!;
    const timestamp = new Date().toISOString().slice(0, 10);
    const filename = `stockpilot-${kind}-${timestamp}.${format}`;
    if (format === 'csv') {
      const content = [
        columns.map((c) => this.escapeCsv(c.header)).join(','),
        ...rows.map((row) => columns.map((c) => this.escapeCsv(this.formatValue(row[c.key]))).join(',')),
      ].join('\r\n');
      return {
        buffer: Buffer.from(`\uFEFF${content}`, 'utf8'),
        filename,
        contentType: 'text/csv; charset=utf-8',
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data');
    sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: 20 }));
    for (const row of rows) sheet.addRow(row);
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    const buffer = (await workbook.xlsx.writeBuffer()) as Buffer;
    return {
      buffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  private async loadRows(kind: ExportKind, query: Record<string, string>, user: AuthenticatedUser): Promise<Array<Record<string, unknown>>> {
    const q = { ...query, page: 1, pageSize: 200 };
    switch (kind) {
      case 'products':
        return (await this.products.findForExport(q as never)) as unknown as Array<Record<string, unknown>>;
      case 'inventory':
        return (await this.inventory.exportRows(q as never, user)) as unknown as Array<Record<string, unknown>>;
      case 'movements':
        return (await this.movements.findForExport(q as never, user)) as unknown as Array<Record<string, unknown>>;
      case 'purchase-orders':
        return (await this.purchaseOrders.findForExport(q as never, user)) as unknown as Array<Record<string, unknown>>;
      case 'suppliers':
        return (await this.suppliers.findForExport()) as unknown as Array<Record<string, unknown>>;
    }
  }

  private formatValue(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toISOString();
    return String(value);
  }

  private escapeCsv(value: string): string {
    return `"${value.replace(/"/g, '""')}"`;
  }
}
