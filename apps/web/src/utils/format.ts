const idr = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const dateTime = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});

export function formatCurrency(value: number | null | undefined): string {
  return idr.format(value ?? 0);
}

export function formatCompactCurrency(value: number | null | undefined): string {
  const amount = value ?? 0;
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `Rp ${(amount / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  if (abs >= 1_000_000) return `Rp ${(amount / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} Jt`;
  if (abs >= 1_000) return `Rp ${(amount / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} Rb`;
  return formatCurrency(amount);
}

export function formatNumber(value: number | null | undefined): string {
  return number.format(value ?? 0);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const parsed = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(parsed.getTime())) return '—';
  return date.format(parsed);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const parsed = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(parsed.getTime())) return '—';
  return dateTime.format(parsed);
}

export function formatRelative(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const parsed = typeof value === 'string' ? new Date(value) : value;
  const diffMinutes = Math.round((Date.now() - parsed.getTime()) / 60_000);
  if (diffMinutes < 1) return 'Baru saja';
  if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
  const hours = Math.round(diffMinutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return formatDate(parsed);
}

export const statusLabels: Record<string, string> = {
  ACTIVE: 'Aktif',
  INACTIVE: 'Nonaktif',
  ARCHIVED: 'Diarsipkan',
  IN_STOCK: 'Stok Aman',
  LOW_STOCK: 'Stok Menipis',
  OUT_OF_STOCK: 'Stok Habis',
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Menunggu Persetujuan',
  IN_TRANSIT: 'Dalam Perjalanan',
  PARTIALLY_RECEIVED: 'Diterima Sebagian',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
  ORDERED: 'Dipesan',
  RECEIVED: 'Diterima',
  RECEIVED_FULL: 'Diterima',
  FAST_MOVING: 'Cepat',
  NORMAL: 'Normal',
  SLOW_MOVING: 'Lambat',
  NON_MOVING: 'Tidak Bergerak',
  OPENING_STOCK: 'Stok Awal',
  PURCHASE_RECEIVED: 'Pembelian Diterima',
  SALES_OUT: 'Penjualan',
  STOCK_ADJUSTMENT: 'Penyesuaian',
  TRANSFER_IN: 'Transfer Masuk',
  TRANSFER_OUT: 'Transfer Keluar',
  CUSTOMER_RETURN: 'Retur Pelanggan',
  SUPPLIER_RETURN: 'Retur Supplier',
  LOGIN: 'Login',
  LOGOUT: 'Logout',
  CREATE: 'Dibuat',
  UPDATE: 'Diperbarui',
  ADJUST: 'Penyesuaian',
  DISPATCH: 'Dikirim',
  APPROVE: 'Disetujui',
  IMPORT: 'Impor Data',
  RECEIVE: 'Penerimaan',
};

export function label(value: string | null | undefined): string {
  if (!value) return '—';
  return statusLabels[value] ?? value.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

export function statusTone(value: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (['ACTIVE', 'COMPLETED', 'RECEIVED', 'IN_STOCK', 'FAST_MOVING'].includes(value)) return 'success';
  if (['LOW_STOCK', 'PARTIALLY_RECEIVED', 'PENDING_APPROVAL', 'SLOW_MOVING', 'IN_TRANSIT'].includes(value)) return 'warning';
  if (['OUT_OF_STOCK', 'CANCELLED', 'ARCHIVED', 'INACTIVE', 'HIGH'].includes(value)) return 'danger';
  if (['ORDERED', 'DRAFT', 'NORMAL', 'MEDIUM'].includes(value)) return 'info';
  return 'neutral';
}
