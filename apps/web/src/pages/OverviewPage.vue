<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpRight,
  Boxes,
  ClipboardList,
  PackageX,
  RefreshCw,
  TrendingUp,
  Wallet,
  Warehouse,
} from 'lucide-vue-next';
import VChart from '@/components/charts/VChart.vue';
import Card from '@/components/ui/Card.vue';
import StatCard from '@/components/ui/StatCard.vue';
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Skeleton from '@/components/ui/Skeleton.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import { analyticsService, categoryService } from '@/services';
import { useAppStore } from '@/stores/app';
import { formatCompactCurrency, formatCurrency, formatDateTime, formatNumber, label } from '@/utils/format';

const app = useAppStore();
const days = ref('30');
const categoryId = ref('');
const refreshKey = ref(0);

const { data, isLoading, isError, refetch } = useQuery({
  queryKey: computed(() => ['dashboard', app.selectedBranchId, categoryId.value, days.value, refreshKey.value]),
  queryFn: () =>
    analyticsService.dashboard({
      ...app.branchParam(),
      ...(categoryId.value ? { categoryId: categoryId.value } : {}),
      from: new Date(Date.now() - Number(days.value) * 86_400_000).toISOString(),
    }),
});

const { data: categories } = useQuery({ queryKey: ['category-options'], queryFn: () => categoryService.options() });

const branchChart = computed(() => ({
  backgroundColor: 'transparent',
  tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: unknown) => formatCurrency(Number(v)) },
  grid: { left: 8, right: 18, top: 12, bottom: 8, containLabel: true },
  xAxis: { type: 'value', axisLabel: { formatter: (v: number) => formatCompactCurrency(v), color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
  yAxis: {
    type: 'category',
    data: (data.value?.inventoryValueByBranch ?? []).map((item) => item.code),
    axisLabel: { color: '#64748b', fontSize: 11 },
    axisTick: { show: false },
    axisLine: { show: false },
  },
  series: [
    {
      type: 'bar',
      barWidth: 14,
      itemStyle: { color: '#2563eb', borderRadius: [0, 6, 6, 0] },
      data: (data.value?.inventoryValueByBranch ?? []).map((item) => item.value),
    },
  ],
}));

const trendChart = computed(() => ({
  backgroundColor: 'transparent',
  tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => `${formatNumber(Number(v))} unit` },
  legend: { data: ['Stok masuk', 'Stok keluar'], bottom: 0, icon: 'circle', itemWidth: 8, itemHeight: 8, textStyle: { fontSize: 11, color: '#64748b' } },
  grid: { left: 8, right: 12, top: 16, bottom: 34, containLabel: true },
  xAxis: {
    type: 'category',
    boundaryGap: false,
    data: (data.value?.stockMovementTrends ?? []).map((item) => item.date.slice(5)),
    axisLabel: { color: '#94a3b8', fontSize: 10, interval: Math.max(0, Math.floor((data.value?.stockMovementTrends?.length ?? 0) / 6)) },
    axisLine: { lineStyle: { color: '#e2e8f0' } },
  },
  yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10, formatter: (v: number) => formatNumber(v) }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
  series: [
    { name: 'Stok masuk', type: 'line', smooth: true, showSymbol: false, lineStyle: { width: 2, color: '#10b981' }, areaStyle: { color: 'rgba(16,185,129,0.08)' }, data: (data.value?.stockMovementTrends ?? []).map((item) => item.inbound) },
    { name: 'Stok keluar', type: 'line', smooth: true, showSymbol: false, lineStyle: { width: 2, color: '#f43f5e' }, areaStyle: { color: 'rgba(244,63,94,0.06)' }, data: (data.value?.stockMovementTrends ?? []).map((item) => item.outbound) },
  ],
}));

const lowChart = computed(() => ({
  backgroundColor: 'transparent',
  tooltip: { trigger: 'item', formatter: '{b}: {c} produk' },
  series: [
    {
      type: 'pie',
      radius: ['58%', '82%'],
      center: ['50%', '48%'],
      avoidLabelOverlap: false,
      itemStyle: { borderColor: '#fff', borderWidth: 2 },
      label: { show: false },
      data: (data.value?.lowStockDistribution ?? []).map((item, index) => ({
        name: item.name,
        value: item.count,
        itemStyle: { color: ['#f59e0b', '#f97316', '#ef4444', '#8b5cf6', '#0ea5e9'][index % 5] },
      })),
    },
  ],
}));

const kpis = computed(() => {
  const k = data.value?.kpis;
  return [
    { label: 'Total Produk', value: formatNumber(k?.totalProducts), icon: Boxes, tone: 'blue' as const, hint: 'Produk aktif' },
    { label: 'Total Stok', value: formatNumber(k?.totalStockQuantity), icon: PackageX, tone: 'violet' as const, hint: 'Unit di semua cabang' },
    { label: 'Nilai Inventori', value: formatCompactCurrency(k?.totalInventoryValue), icon: Wallet, tone: 'emerald' as const, hint: 'Berdasarkan harga beli rata-rata' },
    { label: 'Stok Menipis', value: formatNumber(k?.lowStockProducts), icon: AlertTriangle, tone: 'amber' as const, hint: 'Membutuhkan perhatian' },
    { label: 'Stok Habis', value: formatNumber(k?.outOfStockProducts), icon: ArrowDownToLine, tone: 'rose' as const, hint: 'Segera lakukan reorder' },
    { label: 'Cabang Aktif', value: formatNumber(k?.activeBranches), icon: Warehouse, tone: 'slate' as const, hint: 'Dalam cakupan akses' },
    { label: 'PO Menunggu', value: formatNumber(k?.pendingPurchaseOrders), icon: ClipboardList, tone: 'blue' as const, hint: 'Dipesan / diterima sebagian' },
  ];
});
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-xl font-semibold tracking-tight text-slate-900">Ringkasan Inventori</h1>
        <p class="mt-1 text-sm text-slate-500">Kondisi stok dan pergerakan barang secara real-time dari database.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select v-model="categoryId" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500">
          <option value="">Semua kategori</option>
          <option v-for="category in categories ?? []" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select>
        <select v-model="days" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500">
          <option value="7">7 hari terakhir</option>
          <option value="30">30 hari terakhir</option>
          <option value="90">90 hari terakhir</option>
        </select>
        <Button variant="outline" size="md" @click="refetch()">
          <RefreshCw :size="15" :class="isLoading && 'animate-spin'" /> Segarkan
        </Button>
      </div>
    </div>

    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
      Gagal memuat data dashboard. Periksa koneksi ke server API.
    </div>

    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-7">
      <template v-if="isLoading">
        <Skeleton v-for="n in 7" :key="n" class="h-28 rounded-xl" />
      </template>
      <StatCard v-else v-for="kpi in kpis" :key="kpi.label" v-bind="kpi" />
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <Card class="xl:col-span-2">
        <div class="mb-3 flex items-center justify-between">
          <div>
            <p class="text-sm font-semibold text-slate-800">Nilai Inventori per Cabang</p>
            <p class="text-[11px] text-slate-400">Total nilai stok berdasarkan harga beli rata-rata</p>
          </div>
          <Wallet :size="16" class="text-slate-400" />
        </div>
        <Skeleton v-if="isLoading" class="h-64" />
        <VChart v-else :option="branchChart" height="260px" />
      </Card>
      <Card>
        <div class="mb-3 flex items-center justify-between">
          <div>
            <p class="text-sm font-semibold text-slate-800">Stok Menipis</p>
            <p class="text-[11px] text-slate-400">Distribusi per cabang</p>
          </div>
          <AlertTriangle :size="16" class="text-amber-500" />
        </div>
        <Skeleton v-if="isLoading" class="h-64" />
        <div v-else-if="!data?.lowStockDistribution.length" class="flex h-64 items-center justify-center">
          <EmptyState title="Tidak ada stok menipis" description="Semua produk berada di atas batas minimum." />
        </div>
        <VChart v-else :option="lowChart" height="230px" />
      </Card>
    </div>

    <Card>
      <div class="mb-3 flex items-center justify-between">
        <div>
          <p class="text-sm font-semibold text-slate-800">Tren Pergerakan Stok</p>
          <p class="text-[11px] text-slate-400">Stok masuk dan keluar selama {{ days }} hari terakhir</p>
        </div>
        <Activity :size="16" class="text-slate-400" />
      </div>
      <Skeleton v-if="isLoading" class="h-64" />
      <VChart v-else :option="trendChart" height="250px" />
    </Card>

    <div class="grid gap-4 xl:grid-cols-2">
      <Card>
        <div class="mb-3 flex items-center gap-2">
          <TrendingUp :size="16" class="text-emerald-600" />
          <p class="text-sm font-semibold text-slate-800">Produk Tercepat</p>
        </div>
        <div v-if="isLoading" class="space-y-2"><Skeleton v-for="n in 5" :key="n" class="h-10" /></div>
        <div v-else-if="!data?.topFastMoving.length" class="py-8 text-center text-xs text-slate-400">Belum ada pergerakan.</div>
        <div v-else class="divide-y divide-slate-100">
          <div v-for="(item, index) in data.topFastMoving" :key="item.productId" class="flex items-center gap-3 py-2.5">
            <span class="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 text-[10px] font-bold text-emerald-700">{{ index + 1 }}</span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-medium text-slate-700">{{ item.name }}</p>
              <p class="font-mono text-[10px] text-slate-400">{{ item.sku }}</p>
            </div>
            <div class="text-right">
              <p class="text-xs font-semibold text-slate-800">{{ formatNumber(item.units) }} unit</p>
              <p class="text-[10px] text-slate-400">{{ formatNumber(item.avgDailyOutbound) }}/hari</p>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <div class="mb-3 flex items-center gap-2">
          <ArrowUpRight :size="16" class="text-blue-600" />
          <p class="text-sm font-semibold text-slate-800">Transaksi Terbaru</p>
        </div>
        <div v-if="isLoading" class="space-y-2"><Skeleton v-for="n in 5" :key="n" class="h-10" /></div>
        <div v-else-if="!data?.recentTransactions.length" class="py-8 text-center text-xs text-slate-400">Belum ada transaksi.</div>
        <div v-else class="divide-y divide-slate-100">
          <div v-for="item in data.recentTransactions" :key="item.transactionNumber" class="flex items-center gap-3 py-2.5">
            <Badge :value="item.type" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-medium text-slate-700">{{ item.productName }}</p>
              <p class="text-[10px] text-slate-400">{{ item.branchCode }} · {{ formatDateTime(item.movementDate) }}</p>
            </div>
            <span class="text-xs font-semibold tabular-nums" :class="item.quantity < 0 ? 'text-rose-600' : 'text-emerald-600'">
              {{ item.quantity > 0 ? '+' : '' }}{{ formatNumber(item.quantity) }}
            </span>
          </div>
        </div>
      </Card>
    </div>

    <Card>
      <div class="mb-3 flex items-center gap-2">
        <Activity :size="16" class="text-slate-500" />
        <p class="text-sm font-semibold text-slate-800">Aktivitas Terbaru</p>
      </div>
      <div v-if="isLoading" class="space-y-2"><Skeleton v-for="n in 4" :key="n" class="h-8" /></div>
      <div v-else class="divide-y divide-slate-100">
        <div v-for="item in data?.recentActivity ?? []" :key="item.id" class="flex items-center gap-3 py-2.5 text-xs">
          <Badge :value="item.action" :label="label(item.action)" />
          <span class="min-w-0 flex-1 truncate text-slate-600">{{ item.description ?? item.entityType }}</span>
          <span class="text-slate-400">{{ item.user }}</span>
          <span class="text-slate-400">{{ formatDateTime(item.createdAt) }}</span>
        </div>
      </div>
    </Card>
  </div>
</template>
