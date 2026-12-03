<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { ClipboardList, Plus, Search } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Field from '@/components/ui/Field.vue';
import Dialog from '@/components/ui/Dialog.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { branchService, productService, purchaseOrderService, supplierService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';

const router = useRouter();
const app = useAppStore();
const auth = useAuthStore();
const qc = useQueryClient();
const search = ref('');
const status = ref('');
const page = ref(1);
const pageSize = ref(20);
const createOpen = ref(false);
const supplierId = ref('');
const branchId = ref(app.selectedBranchId);
const expectedDeliveryDate = ref('');
const notes = ref('');
const items = ref([{ productId: '', quantity: 1, unitPrice: 0 }]);

const params = computed(() => ({ page: page.value, pageSize: pageSize.value, search: search.value || undefined, status: status.value || undefined, ...app.branchParam() }));
const { data, isLoading, isError } = useQuery({ queryKey: computed(() => ['purchase-orders', params.value]), queryFn: () => purchaseOrderService.list(params.value) });
const { data: suppliers } = useQuery({ queryKey: ['supplier-options'], queryFn: () => supplierService.options(), staleTime: 300_000, enabled: createOpen });
const { data: branches } = useQuery({ queryKey: ['branch-options'], queryFn: () => branchService.options(), staleTime: 300_000, enabled: createOpen });
const { data: products } = useQuery({ queryKey: ['product-options'], queryFn: () => productService.options(), staleTime: 300_000, enabled: createOpen });
const createMutation = useMutation({
  mutationFn: () => purchaseOrderService.create({ supplierId: supplierId.value, destinationBranchId: branchId.value, expectedDeliveryDate: expectedDeliveryDate.value || undefined, notes: notes.value || undefined, items: items.value.map((item) => ({ ...item, quantity: Number(item.quantity), unitPrice: Number(item.unitPrice) })) }),
  onSuccess: (po) => { app.success('Purchase order dibuat', po.poNumber); createOpen.value = false; void qc.invalidateQueries({ queryKey: ['purchase-orders'] }); void router.push({ name: 'purchase-order-detail', params: { id: po.id } }); },
  onError: (e: Error) => app.error('Gagal membuat purchase order', e.message),
});
const columns: TableColumn[] = [
  { key: 'poNumber', label: 'No. PO', width: '145px' }, { key: 'orderDate', label: 'Tanggal', width: '110px' },
  { key: 'supplierName', label: 'Supplier' }, { key: 'branchCode', label: 'Cabang', width: '80px' },
  { key: 'itemCount', label: 'Produk', align: 'right', width: '80px' }, { key: 'totalAmount', label: 'Total', align: 'right' },
  { key: 'status', label: 'Status', sortable: false }, { key: 'actions', label: '', sortable: false, width: '90px' },
];
function create() {
  if (!supplierId.value || !branchId.value || items.value.some((i) => !i.productId || Number(i.quantity) <= 0 || Number(i.unitPrice) < 0)) { app.error('Data belum lengkap', 'Pilih supplier, cabang, produk, dan kuantitas valid.'); return; }
  createMutation.mutate();
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-4"><div><h1 class="text-xl font-semibold text-slate-900">Purchase Order</h1><p class="mt-1 text-sm text-slate-500">Pesanan pembelian dan penerimaan barang dari supplier.</p></div><Button v-if="auth.canWrite" variant="primary" @click="createOpen = true"><Plus :size="15" /> Buat PO</Button></div>
    <Card :padding="false" class="p-4"><div class="flex flex-wrap gap-3"><div class="relative min-w-56 flex-1"><Search :size="15" class="absolute left-3 top-3 text-slate-400" /><Input v-model="search" class="pl-9" placeholder="Cari nomor PO atau supplier..." @update:model-value="page = 1" /></div><select v-model="status" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs" @change="page = 1"><option value="">Semua status</option><option value="DRAFT">Draft</option><option value="ORDERED">Dipesan</option><option value="PARTIALLY_RECEIVED">Diterima sebagian</option><option value="RECEIVED">Diterima</option><option value="CANCELLED">Dibatalkan</option></select></div></Card>
    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat purchase order.</div>
    <DataTable :columns="columns" :rows="data?.items ?? []" :total="data?.meta.total ?? 0" :page="page" :page-size="pageSize" :loading="isLoading" empty-title="Belum ada purchase order" empty-description="Buat PO untuk memesan barang dari supplier." @update:page="page = $event" @update:page-size="pageSize = $event">
      <template #cell-poNumber="{ row }"><span class="font-mono text-xs font-semibold text-blue-700">{{ row.poNumber }}</span></template><template #cell-orderDate="{ row }">{{ formatDate(row.orderDate as string) }}</template><template #cell-itemCount="{ row }">{{ formatNumber(row.itemCount as number) }}</template><template #cell-totalAmount="{ row }"><span class="font-medium">{{ formatCurrency(row.totalAmount as number) }}</span></template><template #cell-status="{ row }"><Badge :value="row.status as string" /></template><template #cell-actions="{ row }"><Button variant="outline" size="sm" @click="router.push({ name: 'purchase-order-detail', params: { id: row.id } })">Buka</Button></template>
    </DataTable>
    <Dialog v-model:open="createOpen" title="Buat Purchase Order" description="Buat draft PO, lalu periksa sebelum mengirim ke supplier." size="xl">
      <form class="space-y-4" @submit.prevent="create"><div class="grid gap-4 sm:grid-cols-2"><Field label="Supplier" required><select v-model="supplierId" class="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">Pilih supplier</option><option v-for="s in suppliers ?? []" :key="s.id" :value="s.id">{{ s.code }} · {{ s.name }}</option></select></Field><Field label="Cabang penerima" required><select v-model="branchId" class="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">Pilih cabang</option><option v-for="b in branches ?? []" :key="b.id" :value="b.id">{{ b.code }} · {{ b.name }}</option></select></Field><Field label="Perkiraan tiba"><Input v-model="expectedDeliveryDate" type="date" /></Field><Field label="Catatan"><Input v-model="notes" /></Field></div>
        <div class="space-y-2"><div class="flex items-center justify-between"><p class="text-sm font-medium">Produk dipesan</p><Button type="button" variant="outline" size="sm" @click="items.push({ productId: '', quantity: 1, unitPrice: 0 })"><Plus :size="14" /> Tambah</Button></div><div v-for="(item, index) in items" :key="index" class="grid grid-cols-[1fr_95px_130px_40px] gap-2"><select v-model="item.productId" class="h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs"><option value="">Pilih produk</option><option v-for="p in products ?? []" :key="p.id" :value="p.id">{{ p.sku }} · {{ p.name }}</option></select><Input v-model.number="item.quantity" type="number" min="0.01" step="0.01" aria-label="Kuantitas" /><Input v-model.number="item.unitPrice" type="number" min="0" step="0.01" aria-label="Harga per unit" /><Button type="button" variant="ghost" :disabled="items.length === 1" aria-label="Hapus baris" @click="items.splice(index, 1)">×</Button></div></div>
        <div class="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button type="button" variant="outline" @click="createOpen = false">Batal</Button><Button type="submit" variant="primary" :loading="createMutation.isPending.value"><ClipboardList :size="15" /> Buat Draft PO</Button></div></form>
    </Dialog>
  </div>
</template>
