<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import { Archive, Download, Pencil, Plus, Search } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Field from '@/components/ui/Field.vue';
import Dialog from '@/components/ui/Dialog.vue';
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { productService, categoryService, exportService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { formatCurrency, formatNumber } from '@/utils/format';
import type { Product } from '@stockpilot/api-contracts';

const app = useAppStore();
const auth = useAuthStore();
const router = useRouter();
const queryClient = useQueryClient();
const search = ref('');
const categoryId = ref('');
const brand = ref('');
const status = ref('ACTIVE');
const page = ref(1);
const pageSize = ref(20);
const sortBy = ref('name');
const sortOrder = ref<'asc' | 'desc'>('asc');
const formOpen = ref(false);
const editing = ref<Product | null>(null);
const archiving = ref<Product | null>(null);

const params = computed(() => ({
  page: page.value,
  pageSize: pageSize.value,
  search: search.value || undefined,
  categoryId: categoryId.value || undefined,
  brand: brand.value || undefined,
  status: status.value || undefined,
  sortBy: sortBy.value,
  sortOrder: sortOrder.value,
}));

const { data, isLoading, isError } = useQuery({ queryKey: computed(() => ['products', params.value]), queryFn: () => productService.list(params.value) });
const { data: categories } = useQuery({ queryKey: ['category-options'], queryFn: () => categoryService.options(), staleTime: 300_000 });

const schema = toTypedSchema(
  z.object({
    sku: z.string().min(2, 'SKU minimal 2 karakter'),
    name: z.string().min(2, 'Nama produk minimal 2 karakter'),
    categoryId: z.string().min(1, 'Kategori wajib dipilih'),
    brand: z.string().optional(),
    barcode: z.string().optional(),
    unitOfMeasure: z.string().min(1, 'Satuan wajib diisi'),
    averageCost: z.coerce.number().min(0, 'Tidak boleh negatif'),
    sellingPrice: z.coerce.number().min(0).optional(),
    minStock: z.coerce.number().min(0),
    targetStock: z.coerce.number().min(0),
    description: z.string().optional(),
  }),
);

const { handleSubmit, defineField, errors, resetForm, setValues, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: {
    sku: '', name: '', categoryId: '', brand: '', barcode: '', unitOfMeasure: 'pcs',
    averageCost: 0, sellingPrice: 0, minStock: 0, targetStock: 0, description: '',
  },
});
const fields = {
  sku: defineField('sku'),
  name: defineField('name'),
  categoryId: defineField('categoryId'),
  brand: defineField('brand'),
  barcode: defineField('barcode'),
  unitOfMeasure: defineField('unitOfMeasure'),
  averageCost: defineField('averageCost'),
  sellingPrice: defineField('sellingPrice'),
  minStock: defineField('minStock'),
  targetStock: defineField('targetStock'),
  description: defineField('description'),
};

const saveMutation = useMutation({
  mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
    id ? productService.update(id, body) : productService.create(body),
  onSuccess: (_result, variables) => {
    app.success(variables.id ? 'Produk diperbarui' : 'Produk dibuat');
    formOpen.value = false;
    resetForm();
    void queryClient.invalidateQueries({ queryKey: ['products'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  },
  onError: (error: Error) => app.error('Gagal menyimpan produk', error.message),
});

const archiveMutation = useMutation({
  mutationFn: (id: string) => productService.archive(id),
  onSuccess: () => {
    app.success('Produk diarsipkan');
    archiving.value = null;
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  },
  onError: (error: Error) => app.error('Gagal mengarsipkan', error.message),
});

function openCreate() {
  editing.value = null;
  resetForm();
  setValues({ sku: '', name: '', categoryId: '', brand: '', barcode: '', unitOfMeasure: 'pcs', averageCost: 0, sellingPrice: 0, minStock: 0, targetStock: 0, description: '' });
  formOpen.value = true;
}

function openEdit(product: Product) {
  editing.value = product;
  setValues({
    sku: product.sku, name: product.name, categoryId: product.categoryId, brand: product.brand ?? '',
    barcode: product.barcode ?? '', unitOfMeasure: product.unitOfMeasure, averageCost: product.averageCost,
    sellingPrice: product.sellingPrice, minStock: product.minStock, targetStock: product.targetStock,
    description: product.description ?? '',
  });
  formOpen.value = true;
}

const submit = handleSubmit((values) => {
  saveMutation.mutate({ id: editing.value?.id, body: { ...values, categoryId: values.categoryId } });
});

async function download() {
  try {
    const blob = await exportService.download('products', 'xlsx', params.value);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `produk-${new Date().toISOString().slice(0, 10)}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
    app.success('Ekspor produk selesai');
  } catch (error) {
    app.error('Gagal mengekspor', error instanceof Error ? error.message : '');
  }
}

const columns: TableColumn[] = [
  { key: 'sku', label: 'SKU', width: '110px' },
  { key: 'name', label: 'Nama Produk' },
  { key: 'brand', label: 'Merek', width: '130px' },
  { key: 'categoryId', label: 'Kategori', sortable: false, width: '120px' },
  { key: 'averageCost', label: 'Harga Beli', align: 'right' },
  { key: 'minStock', label: 'Min', align: 'right', width: '80px' },
  { key: 'totalStock', label: 'Total Stok', align: 'right' },
  { key: 'status', label: 'Status', sortable: false, width: '110px' },
  { key: 'actions', label: '', sortable: false, width: '90px' },
];
const categoryName = (id: string) => categories.value?.find((category) => category.id === id)?.name ?? '—';
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-xl font-semibold tracking-tight text-slate-900">Produk</h1>
        <p class="mt-1 text-sm text-slate-500">Katalog produk dengan kebijakan stok dan harga beli.</p>
      </div>
      <div class="flex gap-2">
        <Button variant="outline" @click="download"><Download :size="15" /> Ekspor</Button>
        <Button v-if="auth.canWrite" variant="primary" @click="openCreate"><Plus :size="15" /> Tambah Produk</Button>
      </div>
    </div>

    <Card :padding="false" class="p-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-56 flex-1">
          <Search :size="15" class="absolute left-3 top-3 text-slate-400" />
          <Input v-model="search" placeholder="Cari SKU atau nama produk..." class="pl-9" @update:model-value="page = 1" />
        </div>
        <select v-model="categoryId" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1">
          <option value="">Semua kategori</option>
          <option v-for="category in categories ?? []" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select>
        <Input v-model="brand" placeholder="Merek" class="w-36" @update:model-value="page = 1" />
        <select v-model="status" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500" @change="page = 1">
          <option value="ACTIVE">Aktif</option>
          <option value="ARCHIVED">Diarsipkan</option>
        </select>
      </div>
    </Card>

    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat daftar produk.</div>

    <DataTable
      :columns="columns"
      :rows="data?.items ?? []"
      :total="data?.meta.total ?? 0"
      :page="page"
      :page-size="pageSize"
      :sort-by="sortBy"
      :sort-order="sortOrder"
      :loading="isLoading"
      empty-title="Produk tidak ditemukan"
      @update:page="page = $event"
      @update:page-size="pageSize = $event"
      @update:sort="sortBy = $event?.key ?? 'name'; sortOrder = $event?.order ?? 'asc'"
    >
      <template #cell-sku="{ row }"><span class="font-mono text-xs font-medium text-blue-700">{{ row.sku }}</span></template>
      <template #cell-name="{ row }">
        <button class="text-left font-medium text-slate-800 hover:text-blue-600" @click="router.push({ name: 'product-detail', params: { id: row.id } })">{{ row.name }}</button>
        <p class="font-mono text-[10px] text-slate-400">{{ row.barcode ?? 'Tanpa barcode' }}</p>
      </template>
      <template #cell-brand="{ row }">{{ row.brand ?? '—' }}</template>
      <template #cell-categoryId="{ row }">{{ categoryName(String(row.categoryId)) }}</template>
      <template #cell-averageCost="{ row }">{{ formatCurrency(row.averageCost as number) }}</template>
      <template #cell-minStock="{ row }">{{ formatNumber(row.minStock as number) }}</template>
      <template #cell-totalStock="{ row }"><span class="font-semibold tabular-nums">{{ formatNumber(row.totalStock as number) }}</span></template>
      <template #cell-status="{ row }"><Badge :value="row.status as string" /></template>
      <template #cell-actions="{ row }">
        <div v-if="auth.canWrite" class="flex justify-end gap-1">
          <button class="rounded-md p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600" title="Ubah" @click="openEdit(row as unknown as Product)"><Pencil :size="15" /></button>
          <button class="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title="Arsipkan" @click="archiving = row as unknown as Product"><Archive :size="15" /></button>
        </div>
      </template>
    </DataTable>

    <Dialog v-model:open="formOpen" :title="editing ? 'Ubah Produk' : 'Tambah Produk'" description="SKU harus unik di seluruh sistem." size="lg">
      <form class="space-y-4" @submit="submit">
        <div class="grid gap-4 sm:grid-cols-2">
          <Field label="SKU" required :error="errors.sku"><Input v-model="fields.sku[0].value" v-bind="fields.sku[1]" /></Field>
          <Field label="Nama Produk" required :error="errors.name"><Input v-model="fields.name[0].value" v-bind="fields.name[1]" /></Field>
          <Field label="Kategori" required :error="errors.categoryId">
            <select v-model="fields.categoryId[0].value" class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500">
              <option value="">Pilih kategori</option>
              <option v-for="category in categories ?? []" :key="category.id" :value="category.id">{{ category.name }}</option>
            </select>
          </Field>
          <Field label="Merek"><Input v-model="fields.brand[0].value" v-bind="fields.brand[1]" /></Field>
          <Field label="Barcode"><Input v-model="fields.barcode[0].value" v-bind="fields.barcode[1]" /></Field>
          <Field label="Satuan" required :error="errors.unitOfMeasure"><Input v-model="fields.unitOfMeasure[0].value" v-bind="fields.unitOfMeasure[1]" /></Field>
          <Field label="Harga Beli Rata-rata" required :error="errors.averageCost"><Input v-model="fields.averageCost[0].value" v-bind="fields.averageCost[1]" type="number" step="0.01" /></Field>
          <Field label="Harga Jual"><Input v-model="fields.sellingPrice[0].value" v-bind="fields.sellingPrice[1]" type="number" step="0.01" /></Field>
          <Field label="Stok Minimum" :error="errors.minStock"><Input v-model="fields.minStock[0].value" v-bind="fields.minStock[1]" type="number" step="0.01" /></Field>
          <Field label="Stok Target" :error="errors.targetStock"><Input v-model="fields.targetStock[0].value" v-bind="fields.targetStock[1]" type="number" step="0.01" /></Field>
        </div>
        <Field label="Deskripsi">
          <textarea v-model="fields.description[0].value" rows="2" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500" />
        </Field>
        <div class="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" @click="formOpen = false">Batal</Button>
          <Button type="submit" variant="primary" :loading="isSubmitting">{{ editing ? 'Simpan Perubahan' : 'Buat Produk' }}</Button>
        </div>
      </form>
    </Dialog>

    <ConfirmDialog
      :open="Boolean(archiving)"
      title="Arsipkan produk"
      :message="`Produk ${archiving?.name ?? ''} akan diarsipkan. Riwayat pergerakan tetap dipertahankan.`"
      confirm-label="Arsipkan"
      @update:open="!$event && (archiving = null)"
      @confirm="archiving && archiveMutation.mutate(archiving.id)"
    />
  </div>
</template>
