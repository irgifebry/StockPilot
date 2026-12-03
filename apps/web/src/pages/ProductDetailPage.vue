<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { ArrowLeft, Boxes, Package, TrendingUp, Truck, Wallet } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Skeleton from '@/components/ui/Skeleton.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { movementService, productService } from '@/services';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const id = String(route.params.id);
const page = ref(1);

const { data: product, isLoading, isError } = useQuery({
  queryKey: ['product', id],
  queryFn: () => productService.get(id),
});
const { data: movements } = useQuery({
  queryKey: ['product-movements', id, page.value],
  queryFn: () => movementService.list({ productId: id, page: page.value, pageSize: 10 }),
});

const totalValue = computed(() => product.value?.balances.reduce((sum, item) => sum + item.value, 0) ?? 0);
const totalStock = computed(() => product.value?.balances.reduce((sum, item) => sum + item.quantity, 0) ?? 0);

const columns: TableColumn[] = [
  { key: 'transactionNumber', label: 'No. Transaksi', width: '160px' },
  { key: 'movementDate', label: 'Tanggal', width: '120px' },
  { key: 'branchCode', label: 'Cabang', width: '90px' },
  { key: 'movementType', label: 'Jenis', width: '150px' },
  { key: 'quantity', label: 'Qty', align: 'right' },
  { key: 'previousStock', label: 'Sebelum', align: 'right' },
  { key: 'resultingStock', label: 'Sesudah', align: 'right' },
  { key: 'referenceNumber', label: 'Referensi' },
];
</script>

<template>
  <div class="space-y-5">
    <Button variant="ghost" size="sm" @click="router.back()"><ArrowLeft :size="15" /> Kembali</Button>
    <div v-if="isLoading" class="space-y-4"><Skeleton class="h-32" /><Skeleton class="h-64" /></div>
    <div v-else-if="isError || !product" class="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">Produk tidak ditemukan.</div>
    <template v-else>
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono text-xs font-semibold text-blue-700">{{ product.sku }}</span>
            <Badge :value="product.status" />
          </div>
          <h1 class="mt-2 text-xl font-semibold tracking-tight text-slate-900">{{ product.name }}</h1>
          <p class="mt-1 text-sm text-slate-500">{{ product.category?.name }} · {{ product.brand ?? 'Tanpa merek' }} · {{ product.unitOfMeasure }}</p>
        </div>
      </div>

      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card class="flex items-center gap-3"><div class="rounded-lg bg-blue-50 p-2 text-blue-600"><Package :size="18" /></div><div><p class="text-[11px] text-slate-500">Total Stok</p><p class="text-lg font-semibold">{{ formatNumber(totalStock) }}</p></div></Card>
        <Card class="flex items-center gap-3"><div class="rounded-lg bg-emerald-50 p-2 text-emerald-600"><Wallet :size="18" /></div><div><p class="text-[11px] text-slate-500">Nilai Stok</p><p class="text-lg font-semibold">{{ formatCurrency(totalValue) }}</p></div></Card>
        <Card class="flex items-center gap-3"><div class="rounded-lg bg-amber-50 p-2 text-amber-600"><Boxes :size="18" /></div><div><p class="text-[11px] text-slate-500">Min / Target</p><p class="text-lg font-semibold">{{ formatNumber(product.minStock) }} / {{ formatNumber(product.targetStock) }}</p></div></Card>
        <Card class="flex items-center gap-3"><div class="rounded-lg bg-violet-50 p-2 text-violet-600"><TrendingUp :size="18" /></div><div><p class="text-[11px] text-slate-500">Jumlah Transaksi</p><p class="text-lg font-semibold">{{ formatNumber(product.movementCount) }}</p></div></Card>
      </div>

      <div class="grid gap-4 xl:grid-cols-2">
        <Card :padding="false">
          <div class="border-b border-slate-100 px-5 py-4"><p class="text-sm font-semibold text-slate-800">Stok per Cabang</p></div>
          <div class="divide-y divide-slate-100">
            <div v-for="balance in product.balances" :key="balance.branchId" class="flex items-center gap-3 px-5 py-3">
              <div class="min-w-0 flex-1"><p class="text-xs font-medium text-slate-800">{{ balance.branchName }}</p><p class="text-[10px] text-slate-400">{{ balance.branchCode }} · Update {{ formatDate(balance.lastMovementAt) }}</p></div>
              <div class="text-right"><p class="text-xs font-semibold tabular-nums">{{ formatNumber(balance.quantity) }} {{ product.unitOfMeasure }}</p><p class="text-[10px] text-slate-400">{{ formatCurrency(balance.value) }}</p></div>
            </div>
            <div v-if="!product.balances.length" class="p-6 text-center text-xs text-slate-400">Belum ada stok di cabang mana pun.</div>
          </div>
        </Card>

        <Card :padding="false">
          <div class="border-b border-slate-100 px-5 py-4"><p class="text-sm font-semibold text-slate-800">Supplier & Harga</p></div>
          <div class="divide-y divide-slate-100">
            <div v-for="supplier in product.suppliers" :key="supplier.supplierId" class="flex items-center gap-3 px-5 py-3">
              <div class="min-w-0 flex-1"><p class="text-xs font-medium text-slate-800">{{ supplier.supplierName }}</p><p class="text-[10px] text-slate-400">Lead time {{ supplier.leadTimeDays }} hari · MOQ {{ formatNumber(supplier.minOrderQuantity) }}</p></div>
              <Badge v-if="supplier.isPreferred" value="ACTIVE" label="Utama" />
              <span class="text-xs font-semibold tabular-nums">{{ formatCurrency(supplier.purchasePrice) }}</span>
            </div>
            <div v-if="!product.suppliers.length" class="p-6 text-center text-xs text-slate-400">Belum ada supplier untuk produk ini.</div>
          </div>
        </Card>
      </div>

      <Card>
        <div class="mb-4 flex items-center gap-2"><Truck :size="16" class="text-slate-500" /><p class="text-sm font-semibold text-slate-800">Riwayat Pergerakan</p></div>
        <DataTable :columns="columns" :rows="movements?.items ?? []" :total="movements?.meta.total ?? 0" :page="page" :page-size="10" :dense="true" empty-title="Belum ada pergerakan" @update:page="page = $event">
          <template #cell-movementDate="{ row }">{{ formatDate(row.movementDate as string) }}</template>
          <template #cell-movementType="{ row }"><Badge :value="row.movementType as string" /></template>
          <template #cell-quantity="{ row }"><span :class="(row.quantity as number) < 0 ? 'text-rose-600' : 'text-emerald-600'" class="font-semibold tabular-nums">{{ (row.quantity as number) > 0 ? '+' : '' }}{{ formatNumber(row.quantity as number) }}</span></template>
        </DataTable>
      </Card>
    </template>
  </div>
</template>
