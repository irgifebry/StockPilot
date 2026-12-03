<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { ArrowRightLeft, Plus, Search } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Field from '@/components/ui/Field.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { branchService, transferService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { formatDate, formatNumber } from '@/utils/format';

const router = useRouter();
const app = useAppStore();
const auth = useAuthStore();
const queryClient = useQueryClient();
const search = ref('');
const status = ref('');
const page = ref(1);
const pageSize = ref(20);
const createOpen = ref(false);
const sourceBranchId = ref(app.selectedBranchId);
const destinationBranchId = ref('');
const notes = ref('');
const lines = ref([{ productId: '', requestedQuantity: 1 }]);

const params = computed(() => ({ page: page.value, pageSize: pageSize.value, search: search.value || undefined, status: status.value || undefined, ...app.branchParam() }));
const { data, isLoading, isError } = useQuery({ queryKey: computed(() => ['transfers', params.value]), queryFn: () => transferService.list(params.value) });
const { data: branches } = useQuery({ queryKey: ['branch-options'], queryFn: () => branchService.options(), staleTime: 300_000 });
const { data: products } = useQuery({ queryKey: ['product-options'], queryFn: async () => {
  const { productService } = await import('@/services');
  return productService.options();
}, staleTime: 300_000, enabled: createOpen });

const createMutation = useMutation({
  mutationFn: () => transferService.create({ sourceBranchId: sourceBranchId.value, destinationBranchId: destinationBranchId.value, notes: notes.value || undefined, items: lines.value.map((line) => ({ productId: line.productId, requestedQuantity: Number(line.requestedQuantity) })) }),
  onSuccess: (transfer) => {
    app.success('Transfer dibuat', transfer.transferNumber);
    createOpen.value = false;
    lines.value = [{ productId: '', requestedQuantity: 1 }];
    notes.value = '';
    void queryClient.invalidateQueries({ queryKey: ['transfers'] });
    void router.push({ name: 'transfer-detail', params: { id: transfer.id } });
  },
  onError: (error: Error) => app.error('Gagal membuat transfer', error.message),
});

const columns: TableColumn[] = [
  { key: 'transferNumber', label: 'No. Transfer', width: '155px' },
  { key: 'createdAt', label: 'Tanggal', width: '115px' },
  { key: 'sourceBranchCode', label: 'Dari', width: '90px' },
  { key: 'destinationBranchCode', label: 'Ke', width: '90px' },
  { key: 'itemCount', label: 'Produk', align: 'right', width: '85px' },
  { key: 'requestedBy', label: 'Diajukan oleh' },
  { key: 'status', label: 'Status', sortable: false },
  { key: 'actions', label: '', sortable: false, width: '100px' },
];

function closeCreate() { createOpen.value = false; }
function validCreate() {
  if (!sourceBranchId.value || !destinationBranchId.value || sourceBranchId.value === destinationBranchId.value) {
    app.error('Cabang tidak valid', 'Pilih cabang asal dan tujuan yang berbeda.');
    return;
  }
  if (lines.value.some((line) => !line.productId || !Number.isFinite(Number(line.requestedQuantity)) || Number(line.requestedQuantity) <= 0)) {
    app.error('Item belum lengkap', 'Pilih produk dan kuantitas lebih besar dari nol untuk setiap baris.');
    return;
  }
  createMutation.mutate();
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div><h1 class="text-xl font-semibold tracking-tight text-slate-900">Transfer Cabang</h1><p class="mt-1 text-sm text-slate-500">Pindahkan stok antar cabang dengan persetujuan dan jejak transaksi.</p></div>
      <Button v-if="auth.canWrite" variant="primary" @click="createOpen = true"><Plus :size="15" /> Buat Transfer</Button>
    </div>
    <Card :padding="false" class="p-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-56 flex-1"><Search :size="15" class="absolute left-3 top-3 text-slate-400" /><Input v-model="search" class="pl-9" placeholder="Cari nomor transfer atau cabang..." @update:model-value="page = 1" /></div>
        <select v-model="status" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700" @change="page = 1">
          <option value="">Semua status</option><option value="DRAFT">Draft</option><option value="PENDING_APPROVAL">Menunggu persetujuan</option><option value="IN_TRANSIT">Dalam perjalanan</option><option value="PARTIALLY_RECEIVED">Diterima sebagian</option><option value="COMPLETED">Selesai</option><option value="CANCELLED">Dibatalkan</option>
        </select>
      </div>
    </Card>
    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat transfer.</div>
    <DataTable :columns="columns" :rows="data?.items ?? []" :total="data?.meta.total ?? 0" :page="page" :page-size="pageSize" :loading="isLoading" empty-title="Belum ada transfer" empty-description="Buat transfer untuk memindahkan stok antar cabang." @update:page="page = $event" @update:page-size="pageSize = $event">
      <template #cell-transferNumber="{ row }"><span class="font-mono text-xs font-semibold text-blue-700">{{ row.transferNumber }}</span></template>
      <template #cell-createdAt="{ row }">{{ formatDate(row.createdAt as string) }}</template>
      <template #cell-sourceBranchCode="{ row }"><span class="font-medium">{{ row.sourceBranchCode }}</span><p class="text-[10px] text-slate-400">{{ row.sourceBranchName }}</p></template>
      <template #cell-destinationBranchCode="{ row }"><span class="font-medium">{{ row.destinationBranchCode }}</span><p class="text-[10px] text-slate-400">{{ row.destinationBranchName }}</p></template>
      <template #cell-itemCount="{ row }">{{ formatNumber(row.itemCount as number) }}</template>
      <template #cell-status="{ row }"><Badge :value="row.status as string" /></template>
      <template #cell-actions="{ row }"><Button variant="outline" size="sm" @click="router.push({ name: 'transfer-detail', params: { id: row.id } })">Buka</Button></template>
    </DataTable>

    <Dialog v-model:open="createOpen" title="Buat Transfer" description="Transfer baru dibuat sebagai draft. Kirim untuk persetujuan setelah detail diperiksa." size="xl">
      <form class="space-y-4" @submit.prevent="validCreate">
        <div class="grid gap-4 sm:grid-cols-2">
          <Field label="Cabang asal" required><select v-model="sourceBranchId" class="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">Pilih cabang</option><option v-for="branch in branches ?? []" :key="branch.id" :value="branch.id">{{ branch.code }} · {{ branch.name }}</option></select></Field>
          <Field label="Cabang tujuan" required><select v-model="destinationBranchId" class="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">Pilih cabang</option><option v-for="branch in branches ?? []" :key="branch.id" :value="branch.id" :disabled="branch.id === sourceBranchId">{{ branch.code }} · {{ branch.name }}</option></select></Field>
        </div>
        <div class="space-y-2">
          <div class="flex items-center justify-between"><p class="text-sm font-medium text-slate-700">Produk</p><Button type="button" size="sm" variant="outline" @click="lines.push({ productId: '', requestedQuantity: 1 })"><Plus :size="14" /> Tambah baris</Button></div>
          <div v-for="(line, index) in lines" :key="index" class="grid grid-cols-[1fr_120px_40px] gap-2">
            <select v-model="line.productId" class="h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">Pilih produk</option><option v-for="product in products ?? []" :key="product.id" :value="product.id">{{ product.sku }} · {{ product.name }}</option></select>
            <Input v-model="line.requestedQuantity" type="number" min="0.01" step="0.01" aria-label="Kuantitas transfer" />
            <Button type="button" variant="ghost" :disabled="lines.length === 1" aria-label="Hapus baris" @click="lines.splice(index, 1)">×</Button>
          </div>
        </div>
        <Field label="Catatan"><textarea v-model="notes" rows="2" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></Field>
        <div class="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button type="button" variant="outline" @click="closeCreate">Batal</Button><Button type="submit" variant="primary" :loading="createMutation.isPending.value"><ArrowRightLeft :size="15" /> Buat Draft</Button></div>
      </form>
    </Dialog>
  </div>
</template>
