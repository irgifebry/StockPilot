<script setup lang="ts">
import { computed, ref } from 'vue';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import { AlertTriangle, Download, PackagePlus, Search, SlidersHorizontal } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Field from '@/components/ui/Field.vue';
import Dialog from '@/components/ui/Dialog.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { inventoryService, productService, categoryService, exportService } from '@/services';
import { useAppStore } from '@/stores/app';
import { cn } from '@/utils/cn';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import type { InventoryItem } from '@stockpilot/api-contracts';

const app = useAppStore();
const queryClient = useQueryClient();
const search = ref('');
const status = ref('');
const categoryId = ref('');
const page = ref(1);
const pageSize = ref(20);
const sortBy = ref('sku');
const sortOrder = ref<'asc' | 'desc'>('asc');
const adjustOpen = ref(false);
const selected = ref<InventoryItem | null>(null);

const params = computed(() => ({
  page: page.value,
  pageSize: pageSize.value,
  search: search.value || undefined,
  status: status.value || undefined,
  categoryId: categoryId.value || undefined,
  sortBy: sortBy.value,
  sortOrder: sortOrder.value,
  ...app.branchParam(),
}));

const { data, isLoading, isFetching, isError } = useQuery({
  queryKey: computed(() => ['inventory', params.value]),
  queryFn: () => inventoryService.list(params.value),
});

const { data: categories } = useQuery({ queryKey: ['category-options'], queryFn: () => categoryService.options(), staleTime: 300_000 });
const { data: products } = useQuery({
  queryKey: ['product-options'],
  queryFn: () => productService.options(),
  staleTime: 300_000,
  enabled: adjustOpen,
});

const schema = toTypedSchema(
  z.object({
    productId: z.string().min(1, 'Produk wajib dipilih'),
    mode: z.enum(['DELTA', 'SET']),
    quantity: z.coerce.number({ invalid_type_error: 'Masukkan angka' }).refine((v) => v !== 0, 'Nilai tidak boleh nol'),
    notes: z.string().optional(),
  }),
);
const { handleSubmit, defineField, errors, resetForm, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: { productId: '', mode: 'DELTA' as 'DELTA' | 'SET', quantity: 0, notes: '' },
});
const [productId, productAttrs] = defineField('productId');
const [mode] = defineField('mode');
const [quantity, quantityAttrs] = defineField('quantity');
const [notes, notesAttrs] = defineField('notes');

const adjustMutation = useMutation({
  mutationFn: (body: Record<string, unknown>) => inventoryService.adjust(body),
  onSuccess: (result) => {
    app.success('Stok berhasil disesuaikan', `Nomor transaksi ${result.transactionNumber}`);
    adjustOpen.value = false;
    resetForm();
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  },
  onError: (error: Error) => app.error('Gagal menyesuaikan stok', error.message),
});

function openAdjust(item?: InventoryItem) {
  selected.value = item ?? null;
  productId.value = item?.productId ?? '';
  quantity.value = 0;
  notes.value = '';
  adjustOpen.value = true;
}

const submitAdjust = handleSubmit((values) => {
  const branchId = selected.value?.branchId || app.selectedBranchId;
  if (!branchId) {
    app.error('Cabang belum dipilih', 'Pilih cabang terlebih dahulu pada bilah atas.');
    return;
  }
  adjustMutation.mutate({
    branchId,
    productId: values.productId,
    mode: values.mode,
    quantity: Number(values.quantity),
    notes: values.notes || undefined,
  });
});

async function download() {
  try {
    const blob = await exportService.download('inventory', 'xlsx', params.value);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `stok-${new Date().toISOString().slice(0, 10)}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
    app.success('Ekspor selesai');
  } catch (error) {
    app.error('Gagal mengekspor', error instanceof Error ? error.message : '');
  }
}

const columns: TableColumn[] = [
  { key: 'sku', label: 'SKU', sortable: false, width: '110px' },
  { key: 'productName', label: 'Produk', sortable: false },
  { key: 'branchCode', label: 'Cabang', sortable: false, width: '90px' },
  { key: 'quantity', label: 'Stok', align: 'right' },
  { key: 'available', label: 'Tersedia', align: 'right' },
  { key: 'incoming', label: 'Datang', align: 'right' },
  { key: 'averageCost', label: 'Harga Rata-rata', align: 'right' },
  { key: 'value', label: 'Nilai Stok', align: 'right' },
  { key: 'status', label: 'Status', sortable: false },
  { key: 'actions', label: '', sortable: false, width: '60px' },
];
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-xl font-semibold tracking-tight text-slate-900">Stok per Cabang</h1>
        <p class="mt-1 text-sm text-slate-500">Saldo terkini setiap produk di setiap cabang, bersumber dari buku besar pergerakan.</p>
      </div>
      <div class="flex gap-2">
        <Button variant="outline" @click="download"><Download :size="15" /> Ekspor</Button>
        <Button variant="primary" @click="openAdjust()"><PackagePlus :size="15" /> Penyesuaian Stok</Button>
      </div>
    </div>

    <Card :padding="false" class="p-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-56 flex-1">
          <Search :size="15" class="absolute left-3 top-3 text-slate-400" />
          <Input v-model="search" placeholder="Cari SKU atau nama produk..." class="pl-9" @update:model-value="page = 1" />
        </div>
        <div class="flex items-center gap-2 text-xs text-slate-400"><SlidersHorizontal :size="15" /> Filter</div>
        <select v-model="status" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1">
          <option value="">Semua status</option>
          <option value="IN_STOCK">Stok aman</option>
          <option value="LOW_STOCK">Stok menipis</option>
          <option value="OUT_OF_STOCK">Stok habis</option>
        </select>
        <select v-model="categoryId" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1">
          <option value="">Semua kategori</option>
          <option v-for="category in categories ?? []" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select>
        <span v-if="isFetching && !isLoading" class="text-[11px] text-slate-400">Memuat...</span>
      </div>
    </Card>

    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat data stok.</div>

    <DataTable
      :columns="columns"
      :rows="data?.items ?? []"
      :total="data?.meta.total ?? 0"
      :page="page"
      :page-size="pageSize"
      :sort-by="sortBy"
      :sort-order="sortOrder"
      :loading="isLoading"
      empty-title="Tidak ada data stok"
      empty-description="Coba ubah filter atau pilih cabang lain."
      @update:page="page = $event"
      @update:page-size="pageSize = $event"
      @update:sort="sortBy = $event?.key ?? 'sku'; sortOrder = $event?.order ?? 'asc'"
    >
      <template #cell-sku="{ row }"><span class="font-mono text-xs font-medium text-slate-800">{{ row.sku }}</span></template>
      <template #cell-productName="{ row }">
        <p class="font-medium text-slate-800">{{ row.productName }}</p>
        <p class="text-[10px] text-slate-400">{{ row.brand ?? '—' }} · {{ row.unitOfMeasure }}</p>
      </template>
      <template #cell-branchCode="{ row }"><span class="font-medium text-slate-600">{{ row.branchCode }}</span></template>
      <template #cell-quantity="{ row }">
        <span :class="cn('font-semibold tabular-nums', row.status === 'OUT_OF_STOCK' ? 'text-rose-600' : row.status === 'LOW_STOCK' ? 'text-amber-600' : 'text-slate-800')">
          {{ formatNumber(row.quantity) }}
        </span>
      </template>
      <template #cell-averageCost="{ row }">{{ formatCurrency(row.averageCost) }}</template>
      <template #cell-value="{ row }"><span class="font-medium tabular-nums">{{ formatCurrency(row.value) }}</span></template>
      <template #cell-status="{ row }"><Badge :value="row.status" /></template>
      <template #cell-actions="{ row }">
        <button class="rounded-md p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600" title="Sesuaikan stok" @click="openAdjust(row as InventoryItem)">
          <PackagePlus :size="15" />
        </button>
      </template>
    </DataTable>

    <Dialog v-model:open="adjustOpen" title="Penyesuaian Stok" description="Setiap penyesuaian akan tercatat permanen di buku besar." size="md">
      <form class="space-y-4" @submit="submitAdjust">
        <div class="grid gap-4 sm:grid-cols-2">
          <Field label="Produk" required :error="errors.productId">
            <select v-model="productId" v-bind="productAttrs" class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500">
              <option value="">Pilih produk</option>
              <option v-for="product in products ?? []" :key="product.id" :value="product.id">{{ product.sku }} — {{ product.name }}</option>
            </select>
          </Field>
          <Field label="Mode" required>
            <select v-model="mode" class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500">
              <option value="DELTA">Selisih (+ / -)</option>
              <option value="SET">Jumlah akhir (stock opname)</option>
            </select>
          </Field>
          <Field :label="mode === 'SET' ? 'Stok akhir' : 'Selisih stok'" required :error="errors.quantity">
            <Input v-model="quantity" v-bind="quantityAttrs" type="number" step="0.01" />
          </Field>
          <Field label="Catatan" :error="errors.notes">
            <Input v-model="notes" v-bind="notesAttrs" placeholder="Alasan penyesuaian" />
          </Field>
        </div>
        <div class="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle :size="15" class="mt-0.5 shrink-0" />
          <span>Stok negatif tidak diizinkan. Sistem akan menolak penyesuaian yang membuat stok di bawah nol.</span>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" type="button" @click="adjustOpen = false">Batal</Button>
          <Button variant="primary" type="submit" :loading="isSubmitting">Simpan Penyesuaian</Button>
        </div>
      </form>
    </Dialog>
  </div>
</template>
