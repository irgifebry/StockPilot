<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { ArrowLeft, Check, PackageCheck, Send } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Skeleton from '@/components/ui/Skeleton.vue';
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue';
import { purchaseOrderService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const auth = useAuthStore();
const qc = useQueryClient();
const id = String(route.params.id);
const confirmCancel = reactive({ open: false });
const receivePanel = ref<HTMLElement | null>(null);
const received = reactive<Record<string, number>>({});
const receiptNotes = reactive({ value: '' });
const { data: po, isLoading, isError } = useQuery({ queryKey: ['purchase-order', id], queryFn: () => purchaseOrderService.get(id) });
function invalidate() { void qc.invalidateQueries({ queryKey: ['purchase-order', id] }); void qc.invalidateQueries({ queryKey: ['purchase-orders'] }); void qc.invalidateQueries({ queryKey: ['inventory'] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }); }
const actionMutation = useMutation({ mutationFn: (action: 'submit' | 'cancel') => action === 'submit' ? purchaseOrderService.submit(id) : purchaseOrderService.cancel(id), onSuccess: (result) => { app.success('Purchase order diperbarui', result.poNumber); confirmCancel.open = false; invalidate(); }, onError: (e: Error) => app.error('Aksi gagal', e.message) });
const receiveMutation = useMutation({ mutationFn: () => purchaseOrderService.receive(id, { items: po.value?.items.map((item) => ({ itemId: item.id, quantity: Number(received[item.id] ?? 0) })).filter((item) => item.quantity > 0) ?? [], notes: receiptNotes.value || undefined }), onSuccess: (result) => { app.success('Penerimaan dicatat', result.poNumber); receiptNotes.value = ''; invalidate(); }, onError: (e: Error) => app.error('Gagal menerima barang', e.message) });
function receive() {
  const nonzero = po.value?.items.filter((item) => Number(received[item.id] ?? 0) > 0) ?? [];
  if (!nonzero.length) { app.error('Kuantitas belum diisi', 'Masukkan jumlah yang diterima untuk minimal satu produk.'); return; }
  const over = nonzero.find((item) => Number(received[item.id]) > item.remainingQuantity);
  if (over) { app.error('Jumlah melebihi sisa', `${over.product.name}: sisa ${formatNumber(over.remainingQuantity)} ${over.product.unitOfMeasure}.`); return; }
  receiveMutation.mutate();
}
</script>

<template>
  <div class="space-y-5"><Button variant="ghost" size="sm" @click="router.push({ name: 'purchase-orders' })"><ArrowLeft :size="15" /> Purchase Order</Button><div v-if="isLoading" class="space-y-4"><Skeleton class="h-32" /><Skeleton class="h-64" /></div><div v-else-if="isError || !po" class="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">Purchase order tidak ditemukan.</div><template v-else>
    <Card><div class="flex flex-wrap items-start justify-between gap-4"><div><div class="flex items-center gap-2"><span class="font-mono text-xs font-semibold text-blue-700">{{ po.poNumber }}</span><Badge :value="po.status" /></div><h1 class="mt-2 text-xl font-semibold text-slate-900">{{ po.supplier.name }}</h1><p class="mt-1 text-xs text-slate-500">{{ po.destinationBranch.code }} · {{ po.destinationBranch.name }} · Dipesan {{ formatDate(po.orderDate) }}</p><p v-if="po.expectedDeliveryDate" class="mt-1 text-xs text-slate-500">Perkiraan tiba {{ formatDate(po.expectedDeliveryDate) }}</p></div><div class="flex gap-2"><Button v-if="po.status === 'DRAFT' && auth.canWrite" variant="primary" :loading="actionMutation.isPending.value" @click="actionMutation.mutate('submit')"><Send :size="15" /> Kirim ke Supplier</Button><Button v-if="['ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status) && auth.canWrite" variant="outline" @click="receivePanel?.scrollIntoView({ behavior: 'smooth' })"><PackageCheck :size="15" /> Terima Barang</Button><Button v-if="['DRAFT', 'ORDERED'].includes(po.status) && auth.canWrite" variant="outline" @click="confirmCancel.open = true">Batalkan</Button></div></div><p v-if="po.notes" class="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{{ po.notes }}</p></Card>
    <Card :padding="false"><div class="border-b border-slate-100 px-5 py-4"><h2 class="text-sm font-semibold text-slate-800">Rincian Pesanan</h2></div><div class="overflow-x-auto"><table class="w-full min-w-[650px] text-sm"><thead class="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th class="px-5 py-3">Produk</th><th class="px-3 py-3 text-right">Dipesan</th><th class="px-3 py-3 text-right">Diterima</th><th class="px-3 py-3 text-right">Sisa</th><th class="px-3 py-3 text-right">Harga</th><th class="px-5 py-3 text-right">Subtotal</th></tr></thead><tbody><tr v-for="item in po.items" :key="item.id" class="border-t border-slate-100"><td class="px-5 py-3"><p class="font-medium">{{ item.product.name }}</p><p class="font-mono text-[10px] text-slate-400">{{ item.product.sku }}</p></td><td class="px-3 py-3 text-right">{{ formatNumber(item.quantity) }}</td><td class="px-3 py-3 text-right">{{ formatNumber(item.receivedQuantity) }}</td><td class="px-3 py-3 text-right">{{ formatNumber(item.remainingQuantity) }}</td><td class="px-3 py-3 text-right">{{ formatCurrency(item.unitPrice) }}</td><td class="px-5 py-3 text-right font-medium">{{ formatCurrency(item.lineTotal) }}</td></tr></tbody><tfoot><tr class="border-t border-slate-200"><td colspan="5" class="px-5 py-3 text-right font-semibold">Total</td><td class="px-5 py-3 text-right font-semibold">{{ formatCurrency(po.totalAmount) }}</td></tr></tfoot></table></div></Card>
    <Card v-if="['ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status) && auth.canWrite" id="po-receive"><h2 class="text-sm font-semibold">Penerimaan Barang</h2><p class="mt-1 text-xs text-slate-500">Masukkan jumlah diterima saat ini. Penerimaan sebagian didukung.</p><div class="mt-4 space-y-2"><div v-for="item in po.items.filter((entry) => entry.remainingQuantity > 0)" :key="item.id" class="grid grid-cols-[1fr_120px] items-center gap-3 rounded-lg border border-slate-100 p-3"><div><p class="text-xs font-medium">{{ item.product.name }}</p><p class="text-[10px] text-slate-400">Sisa {{ formatNumber(item.remainingQuantity) }} {{ item.product.unitOfMeasure }}</p></div><Input v-model.number="received[item.id]" type="number" min="0" :max="item.remainingQuantity" step="0.01" :aria-label="`Jumlah diterima ${item.product.name}`" /></div></div><Input v-model="receiptNotes.value" class="mt-3" placeholder="Catatan penerimaan (opsional)" /><div class="mt-4 flex justify-end"><Button variant="primary" :loading="receiveMutation.isPending.value" @click="receive"><Check :size="15" /> Simpan Penerimaan</Button></div></Card>
    <Card v-if="po.receipts.length"><h2 class="text-sm font-semibold">Riwayat Penerimaan</h2><div class="mt-3 divide-y divide-slate-100"><div v-for="receipt in po.receipts" :key="receipt.id" class="flex flex-wrap justify-between gap-2 py-3"><div><p class="font-mono text-xs font-medium text-blue-700">{{ receipt.receiptNumber }}</p><p class="mt-1 text-[11px] text-slate-500">{{ receipt.receivedBy }} · {{ formatDateTime(receipt.receivedAt) }}</p><p v-if="receipt.notes" class="mt-1 text-xs text-slate-600">{{ receipt.notes }}</p></div><span class="text-xs text-slate-500">{{ receipt.items.reduce((sum, item) => sum + item.quantity, 0) }} unit</span></div></div></Card>
  </template><ConfirmDialog :open="confirmCancel.open" title="Batalkan purchase order?" message="PO akan dibatalkan dan tidak bisa menerima barang." confirm-label="Batalkan PO" danger :loading="actionMutation.isPending.value" @update:open="confirmCancel.open = $event" @confirm="actionMutation.mutate('cancel')" /></div>
</template>
