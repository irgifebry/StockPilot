<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import { AlertTriangle, BarChart3, Clock3, RefreshCw, TrendingDown, TrendingUp } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { analyticsService } from '@/services';
import { useAppStore } from '@/stores/app';
import { formatCompactCurrency, formatCurrency, formatNumber } from '@/utils/format';

const app = useAppStore(); const period = ref(30); const tab = ref<'fast' | 'slow' | 'reorder'>('fast'); const page = ref(1); const pageSize = ref(20);
const params = computed(() => ({ days: period.value, page: page.value, pageSize: pageSize.value, ...app.branchParam() }));
const analysis = useQuery({ queryKey: computed(() => ['movement-analysis', 'fast', params.value]), queryFn: () => analyticsService.movement('fast-moving', params.value) });
const slow = useQuery({ queryKey: computed(() => ['movement-analysis', 'slow', params.value]), queryFn: () => analyticsService.movement('slow-moving', params.value), enabled: computed(() => tab.value === 'slow') });
const reorder = useQuery({ queryKey: computed(() => ['reorder-recommendations', params.value]), queryFn: () => analyticsService.reorder(params.value), enabled: computed(() => tab.value === 'reorder') });
const rules = useQuery({ queryKey: ['analytics-rules'], queryFn: () => analyticsService.rules(), staleTime: 300_000 });
const rows = computed<Array<Record<string, unknown>>>(() => tab.value === 'fast' ? (analysis.data.value?.fastMoving ?? []) as unknown as Array<Record<string, unknown>> : tab.value === 'slow' ? [...(slow.data.value?.slowMoving ?? []), ...(slow.data.value?.nonMoving ?? [])] as unknown as Array<Record<string, unknown>> : (reorder.data.value?.items ?? []) as unknown as Array<Record<string, unknown>>);
const loading = computed(() => tab.value === 'fast' ? analysis.isLoading.value : tab.value === 'slow' ? slow.isLoading.value : reorder.isLoading.value);
const columns = computed<TableColumn[]>(() => tab.value === 'reorder' ? [
  { key: 'sku', label: 'SKU', width: '100px' }, { key: 'name', label: 'Produk' }, { key: 'branchCode', label: 'Cabang', width: '80px' },
  { key: 'currentStock', label: 'Stok', align: 'right' }, { key: 'reorderPoint', label: 'Titik pesan', align: 'right' },
  { key: 'suggestedReorderQuantity', label: 'Saran order', align: 'right' }, { key: 'preferredSupplier', label: 'Supplier' }, { key: 'urgency', label: 'Urgensi', sortable: false },
] : [
  { key: 'sku', label: 'SKU', width: '100px' }, { key: 'name', label: 'Produk' }, { key: 'category', label: 'Kategori' },
  { key: 'totalOutbound', label: 'Keluar', align: 'right' }, { key: 'avgDailyOutbound', label: 'Rata-rata/hari', align: 'right' },
  { key: 'stock', label: 'Stok', align: 'right' }, { key: 'stockValue', label: 'Nilai stok', align: 'right' }, { key: 'classification', label: 'Klasifikasi', sortable: false },
]);
function changeTab(value: 'fast' | 'slow' | 'reorder') { tab.value = value; page.value = 1; }
function supplierName(value: unknown) { return value && typeof value === 'object' && 'name' in value ? String(value.name) : 'Belum ada'; }
</script>

<template>
  <div class="space-y-5"><div class="flex flex-wrap items-end justify-between gap-4"><div><h1 class="text-xl font-semibold text-slate-900">Stock Intelligence</h1><p class="mt-1 text-sm text-slate-500">Analisis pergerakan dan saran pemesanan dari riwayat transaksi.</p></div><div class="flex items-center gap-2"><select v-model.number="period" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs" @change="page = 1"><option :value="7">7 hari</option><option :value="30">30 hari</option><option :value="90">90 hari</option></select><Button variant="outline" @click="analysis.refetch(); slow.refetch(); reorder.refetch()"><RefreshCw :size="14"/> Segarkan</Button></div></div>
    <div class="grid gap-3 sm:grid-cols-3"><Card class="flex items-center gap-3"><TrendingUp :size="20" class="text-emerald-600"/><div><p class="text-[11px] text-slate-500">Cepat bergerak</p><p class="text-lg font-semibold">{{ formatNumber(analysis.data.value?.summary.fastMovingCount) }}</p></div></Card><Card class="flex items-center gap-3"><TrendingDown :size="20" class="text-amber-600"/><div><p class="text-[11px] text-slate-500">Lambat bergerak</p><p class="text-lg font-semibold">{{ formatNumber(slow.data.value?.summary.slowMovingCount) }}</p></div></Card><Card class="flex items-center gap-3"><Clock3 :size="20" class="text-rose-600"/><div><p class="text-[11px] text-slate-500">Nilai stok tidak bergerak</p><p class="text-lg font-semibold">{{ formatCompactCurrency(slow.data.value?.summary.valueTiedInNonMoving) }}</p></div></Card></div>
    <Card><div class="flex flex-wrap gap-2"><Button :variant="tab === 'fast' ? 'default' : 'outline'" @click="changeTab('fast')"><TrendingUp :size="14"/> Cepat bergerak</Button><Button :variant="tab === 'slow' ? 'default' : 'outline'" @click="changeTab('slow')"><TrendingDown :size="14"/> Lambat / tidak bergerak</Button><Button :variant="tab === 'reorder' ? 'default' : 'outline'" @click="changeTab('reorder')"><AlertTriangle :size="14"/> Rekomendasi reorder</Button></div><div class="mt-4 overflow-x-auto"><DataTable :columns="columns" :rows="rows" :total="rows.length" :page="page" :page-size="pageSize" :loading="loading" empty-title="Belum ada data analisis" empty-description="Perlu ada riwayat pergerakan untuk membuat analisis." @update:page="page = $event" @update:page-size="pageSize = $event"><template #cell-sku="{ row }"><span class="font-mono text-xs text-blue-700">{{ row.sku }}</span></template><template #cell-name="{ row }"><span class="font-medium">{{ row.name }}</span><p v-if="row.basis" class="text-[10px] text-slate-400">{{ row.basis }}</p></template><template #cell-totalOutbound="{ row }">{{ formatNumber(Number(row.totalOutbound)) }}</template><template #cell-avgDailyOutbound="{ row }">{{ formatNumber(Number(row.avgDailyOutbound)) }}</template><template #cell-currentStock="{ row }">{{ formatNumber(Number(row.currentStock)) }}</template><template #cell-stock="{ row }">{{ formatNumber(Number(row.stock)) }}</template><template #cell-stockValue="{ row }">{{ formatCurrency(Number(row.stockValue)) }}</template><template #cell-reorderPoint="{ row }">{{ formatNumber(Number(row.reorderPoint)) }}</template><template #cell-suggestedReorderQuantity="{ row }"><span class="font-semibold">{{ formatNumber(Number(row.suggestedReorderQuantity)) }}</span></template><template #cell-preferredSupplier="{ row }">{{ supplierName(row.preferredSupplier) }}</template><template #cell-urgency="{ row }"><Badge :value="row.urgency as string" /></template><template #cell-classification="{ row }"><Badge :value="row.classification as string" /></template></DataTable></div></Card>
    <Card v-if="rules.data.value"><div class="flex items-center gap-2"><BarChart3 :size="16" class="text-slate-500"/><h2 class="text-sm font-semibold">Metodologi</h2></div><p class="mt-2 text-xs leading-relaxed text-slate-600">{{ rules.data.value.description }}</p><p class="mt-2 text-[11px] text-slate-400">Jendela analisis {{ period }} hari · ambang cepat ≥ {{ rules.data.value.fastMovingMinDaily }} unit/hari</p></Card>
  </div>
</template>
