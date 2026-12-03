<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import { Download, Search } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { movementService, exportService } from '@/services';
import { useAppStore } from '@/stores/app';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';

const app = useAppStore();
const search = ref('');
const type = ref('');
const from = ref('');
const to = ref('');
const page = ref(1);
const pageSize = ref(20);

const params = computed(() => ({
  page: page.value,
  pageSize: pageSize.value,
  search: search.value || undefined,
  type: type.value || undefined,
  from: from.value || undefined,
  to: to.value || undefined,
  ...app.branchParam(),
}));
const { data, isLoading, isError } = useQuery({ queryKey: computed(() => ['movements', params.value]), queryFn: () => movementService.list(params.value) });

async function download(format: 'csv' | 'xlsx') {
  try {
    const blob = await exportService.download('movements', format, params.value);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pergerakan-stok-${new Date().toISOString().slice(0, 10)}.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
    app.success('Ekspor selesai');
  } catch (error) {
    app.error('Gagal mengekspor', error instanceof Error ? error.message : '');
  }
}

const columns: TableColumn[] = [
  { key: 'transactionNumber', label: 'No. Transaksi', width: '165px' },
  { key: 'movementDate', label: 'Tanggal', width: '115px' },
  { key: 'movementType', label: 'Jenis', width: '155px' },
  { key: 'productSku', label: 'SKU', width: '110px' },
  { key: 'productName', label: 'Produk' },
  { key: 'branchCode', label: 'Cabang', width: '85px' },
  { key: 'quantity', label: 'Kuantitas', align: 'right' },
  { key: 'previousStock', label: 'Sebelum', align: 'right' },
  { key: 'resultingStock', label: 'Sesudah', align: 'right' },
  { key: 'unitCost', label: 'Harga Satuan', align: 'right' },
  { key: 'createdByName', label: 'Petugas', width: '130px' },
];
const movementTypes = [
  'OPENING_STOCK', 'PURCHASE_RECEIVED', 'SALES_OUT', 'STOCK_ADJUSTMENT',
  'TRANSFER_IN', 'TRANSFER_OUT', 'CUSTOMER_RETURN', 'SUPPLIER_RETURN',
];
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-xl font-semibold tracking-tight text-slate-900">Pergerakan Stok</h1>
        <p class="mt-1 text-sm text-slate-500">Buku besar permanen: setiap perubahan stok memiliki jejak audit.</p>
      </div>
      <div class="flex gap-2">
        <Button variant="outline" size="sm" @click="download('csv')">CSV</Button>
        <Button variant="outline" size="sm" @click="download('xlsx')"><Download :size="14" /> XLSX</Button>
      </div>
    </div>

    <Card :padding="false" class="p-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-56 flex-1">
          <Search :size="15" class="absolute left-3 top-3 text-slate-400" />
          <Input v-model="search" placeholder="Cari no. transaksi, SKU, atau produk..." class="pl-9" @update:model-value="page = 1" />
        </div>
        <select v-model="type" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1">
          <option value="">Semua jenis</option>
          <option v-for="item in movementTypes" :key="item" :value="item">{{ item.replaceAll('_', ' ').toLowerCase() }}</option>
        </select>
        <input v-model="from" type="date" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1" />
        <span class="text-xs text-slate-400">s/d</span>
        <input v-model="to" type="date" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1" />
      </div>
    </Card>

    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat buku besar.</div>

    <DataTable
      :columns="columns"
      :rows="data?.items ?? []"
      :total="data?.meta.total ?? 0"
      :page="page"
      :page-size="pageSize"
      :loading="isLoading"
      dense
      empty-title="Tidak ada transaksi"
      @update:page="page = $event"
      @update:page-size="pageSize = $event"
    >
      <template #cell-transactionNumber="{ row }"><span class="font-mono text-[11px] font-medium text-blue-700">{{ row.transactionNumber }}</span></template>
      <template #cell-movementDate="{ row }">{{ formatDate(row.movementDate as string) }}</template>
      <template #cell-movementType="{ row }"><Badge :value="row.movementType as string" /></template>
      <template #cell-productSku="{ row }"><span class="font-mono text-[11px] text-slate-500">{{ row.productSku }}</span></template>
      <template #cell-productName="{ row }"><span class="font-medium text-slate-800">{{ row.productName }}</span></template>
      <template #cell-branchCode="{ row }"><span class="font-medium text-slate-600">{{ row.branchCode }}</span></template>
      <template #cell-quantity="{ row }"><span class="font-semibold tabular-nums" :class="(row.quantity as number) < 0 ? 'text-rose-600' : 'text-emerald-600'">{{ (row.quantity as number) > 0 ? '+' : '' }}{{ formatNumber(row.quantity as number) }}</span></template>
      <template #cell-previousStock="{ row }">{{ formatNumber(row.previousStock as number) }}</template>
      <template #cell-resultingStock="{ row }"><span class="font-medium tabular-nums">{{ formatNumber(row.resultingStock as number) }}</span></template>
      <template #cell-unitCost="{ row }">{{ formatCurrency(row.unitCost as number) }}</template>
    </DataTable>
  </div>
</template>
