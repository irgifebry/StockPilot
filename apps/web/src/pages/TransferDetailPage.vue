<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { ArrowLeft, Check, ClipboardCheck, PackageCheck, Send, X } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Skeleton from '@/components/ui/Skeleton.vue';
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue';
import { transferService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { formatDateTime, formatNumber } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const auth = useAuthStore();
const queryClient = useQueryClient();
const id = String(route.params.id);
const confirmAction = reactive<{ kind: 'dispatch' | 'cancel' | null }>({ kind: null });
const receiveQuantities = reactive<Record<string, number>>({});
const receiveNotes = reactive({ value: '' });
const receivePanel = ref<HTMLElement | null>(null);

const { data: transfer, isLoading, isError } = useQuery({ queryKey: ['transfer', id], queryFn: () => transferService.get(id) });
const canManage = computed(() => auth.user?.role === 'SUPER_ADMIN' || auth.user?.role === 'PURCHASING_MANAGER' || auth.user?.role === 'BRANCH_MANAGER');

function invalidate() {
  void queryClient.invalidateQueries({ queryKey: ['transfer', id] });
  void queryClient.invalidateQueries({ queryKey: ['transfers'] });
  void queryClient.invalidateQueries({ queryKey: ['inventory'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

const actionMutation = useMutation({
  mutationFn: async (action: 'submit' | 'approve' | 'dispatch' | 'cancel') => {
    if (action === 'submit') return transferService.submit(id);
    if (action === 'approve') return transferService.approve(id);
    if (action === 'dispatch') return transferService.dispatch(id);
    return transferService.cancel(id);
  },
  onSuccess: (result, action) => { app.success('Status transfer diperbarui', result.transferNumber); confirmAction.kind = null; invalidate(); },
  onError: (error: Error) => app.error('Aksi transfer gagal', error.message),
});

const receiveMutation = useMutation({
  mutationFn: () => transferService.receive(id, {
    items: transfer.value?.items.map((item) => ({ itemId: item.id, quantity: Number(receiveQuantities[item.id] ?? 0) })).filter((item) => item.quantity > 0) ?? [],
    notes: receiveNotes.value || undefined,
  }),
  onSuccess: (result) => { app.success('Penerimaan dicatat', result.transferNumber); receiveNotes.value = ''; invalidate(); },
  onError: (error: Error) => app.error('Penerimaan gagal', error.message),
});

const timeline = computed(() => transfer.value?.timeline ?? []);
function receive() {
  const items = transfer.value?.items.filter((item) => Number(receiveQuantities[item.id] ?? 0) > 0) ?? [];
  if (!items.length) { app.error('Kuantitas belum diisi', 'Masukkan jumlah yang diterima untuk minimal satu produk.'); return; }
  const over = items.find((item) => Number(receiveQuantities[item.id]) > item.remainingQuantity);
  if (over) { app.error('Kuantitas melebihi sisa', `${over.product.name}: sisa ${formatNumber(over.remainingQuantity)} ${over.product.unitOfMeasure}.`); return; }
  receiveMutation.mutate();
}
</script>

<template>
  <div class="space-y-5">
    <Button variant="ghost" size="sm" @click="router.push({ name: 'transfers' })"><ArrowLeft :size="15" /> Transfer</Button>
    <div v-if="isLoading" class="space-y-4"><Skeleton class="h-28" /><Skeleton class="h-72" /></div>
    <div v-else-if="isError || !transfer" class="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">Transfer tidak ditemukan atau tidak dapat diakses.</div>
    <template v-else>
      <Card>
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div><div class="flex flex-wrap items-center gap-2"><span class="font-mono text-xs font-semibold text-blue-700">{{ transfer.transferNumber }}</span><Badge :value="transfer.status" /></div><h1 class="mt-2 text-xl font-semibold text-slate-900">{{ transfer.sourceBranch.name }} <span class="text-slate-400">→</span> {{ transfer.destinationBranch.name }}</h1><p class="mt-1 text-xs text-slate-500">Dibuat {{ formatDateTime(transfer.createdAt) }} oleh {{ transfer.requestedBy.fullName }}</p></div>
          <div class="flex flex-wrap gap-2">
            <Button v-if="transfer.status === 'DRAFT' && auth.canWrite" variant="primary" :loading="actionMutation.isPending.value" @click="actionMutation.mutate('submit')"><Send :size="15" /> Kirim Persetujuan</Button>
            <Button v-if="transfer.status === 'PENDING_APPROVAL' && canManage" variant="primary" :loading="actionMutation.isPending.value" @click="actionMutation.mutate('approve')"><Check :size="15" /> Setujui</Button>
            <Button v-if="transfer.status === 'PENDING_APPROVAL' && canManage" variant="outline" :loading="actionMutation.isPending.value" @click="confirmAction.kind = 'cancel'">Batalkan</Button>
            <Button v-if="transfer.status === 'PENDING_APPROVAL' && auth.canWrite && (transfer.approvedAt || canManage)" variant="outline" :loading="actionMutation.isPending.value" @click="confirmAction.kind = 'dispatch'"><PackageCheck :size="15" /> Konfirmasi Pengiriman</Button>
            <Button v-if="['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status) && auth.canWrite" variant="outline" @click="receivePanel?.scrollIntoView({ behavior: 'smooth' })"><ClipboardCheck :size="15" /> Catat Penerimaan</Button>
          </div>
        </div>
        <p v-if="transfer.notes" class="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{{ transfer.notes }}</p>
      </Card>

      <div class="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div class="space-y-4">
          <Card :padding="false">
            <div class="border-b border-slate-100 px-5 py-4"><h2 class="text-sm font-semibold text-slate-800">Rincian Produk</h2></div>
            <div class="overflow-x-auto"><table class="w-full min-w-[620px] text-sm"><thead class="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th class="px-5 py-3">Produk</th><th class="px-3 py-3 text-right">Diminta</th><th class="px-3 py-3 text-right">Dikirim</th><th class="px-3 py-3 text-right">Diterima</th><th class="px-5 py-3 text-right">Sisa</th></tr></thead><tbody><tr v-for="item in transfer.items" :key="item.id" class="border-t border-slate-100"><td class="px-5 py-3"><p class="font-medium text-slate-800">{{ item.product.name }}</p><p class="font-mono text-[10px] text-slate-400">{{ item.product.sku }}</p></td><td class="px-3 py-3 text-right tabular-nums">{{ formatNumber(item.requestedQuantity) }}</td><td class="px-3 py-3 text-right tabular-nums">{{ formatNumber(item.dispatchedQuantity) }}</td><td class="px-3 py-3 text-right tabular-nums">{{ formatNumber(item.receivedQuantity) }}</td><td class="px-5 py-3 text-right font-semibold tabular-nums">{{ formatNumber(item.remainingQuantity) }} {{ item.product.unitOfMeasure }}</td></tr></tbody></table></div>
          </Card>

          <Card v-if="['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status) && auth.canWrite" id="receive-panel" ref="receivePanel">
            <h2 class="text-sm font-semibold text-slate-800">Catat Penerimaan</h2><p class="mt-1 text-xs text-slate-500">Masukkan jumlah yang benar-benar diterima. Penerimaan sebagian didukung.</p>
            <div class="mt-4 space-y-2">
              <div v-for="item in transfer.items.filter((entry) => entry.remainingQuantity > 0)" :key="item.id" class="grid grid-cols-[1fr_120px] items-center gap-3 rounded-lg border border-slate-100 p-3">
                <div><p class="text-xs font-medium text-slate-800">{{ item.product.name }}</p><p class="text-[10px] text-slate-400">Sisa {{ formatNumber(item.remainingQuantity) }} {{ item.product.unitOfMeasure }}</p></div>
                <Input v-model.number="receiveQuantities[item.id]" type="number" min="0" :max="item.remainingQuantity" step="0.01" :aria-label="`Jumlah diterima ${item.product.name}`" />
              </div>
            </div>
            <Input v-model="receiveNotes.value" class="mt-3" placeholder="Catatan penerimaan (opsional)" />
            <div class="mt-4 flex justify-end"><Button variant="primary" :loading="receiveMutation.isPending.value" @click="receive"><ClipboardCheck :size="15" /> Simpan Penerimaan</Button></div>
          </Card>
        </div>

        <Card>
          <h2 class="text-sm font-semibold text-slate-800">Riwayat Status</h2>
          <ol class="mt-4 space-y-4">
            <li v-for="(event, index) in timeline" :key="`${event.status}-${index}`" class="relative flex gap-3">
              <span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" :class="event.at ? 'bg-blue-600' : 'bg-slate-200'" />
              <span v-if="index < timeline.length - 1" class="absolute left-[4px] top-4 h-full w-px bg-slate-200" />
              <div><p class="text-xs font-medium text-slate-800">{{ event.label }}</p><p class="mt-0.5 text-[10px] text-slate-400">{{ event.at ? formatDateTime(event.at) : 'Belum dilakukan' }}</p><p v-if="event.detail" class="mt-1 text-[11px] text-slate-500">{{ event.detail }}</p></div>
            </li>
          </ol>
        </Card>
      </div>
    </template>

    <ConfirmDialog :open="confirmAction.kind !== null" :title="confirmAction.kind === 'cancel' ? 'Batalkan transfer?' : 'Konfirmasi pengiriman?'" :message="confirmAction.kind === 'cancel' ? 'Transfer akan dibatalkan. Tindakan ini tidak dapat dibatalkan.' : 'Konfirmasi hanya setelah barang fisik berangkat. Stok cabang asal akan dikurangi.'" :confirm-label="confirmAction.kind === 'cancel' ? 'Batalkan Transfer' : 'Konfirmasi Kirim'" :danger="confirmAction.kind === 'cancel'" :loading="actionMutation.isPending.value" @update:open="!$event && (confirmAction.kind = null)" @confirm="actionMutation.mutate(confirmAction.kind === 'cancel' ? 'cancel' : 'dispatch')" />
  </div>
</template>
