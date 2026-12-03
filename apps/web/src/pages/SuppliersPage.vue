<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { Archive, Plus, Search } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Input from '@/components/ui/Input.vue';
import Field from '@/components/ui/Field.vue';
import Dialog from '@/components/ui/Dialog.vue';
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { supplierService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { formatNumber } from '@/utils/format';
import type { Supplier } from '@stockpilot/api-contracts';

const router = useRouter(); const app = useAppStore(); const auth = useAuthStore(); const qc = useQueryClient();
const search = ref(''); const status = ref('ACTIVE'); const page = ref(1); const pageSize = ref(20); const open = ref(false); const editing = ref<Supplier | null>(null); const archiving = ref<Supplier | null>(null);
const form = ref({ code: '', name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' });
const params = computed(() => ({ page: page.value, pageSize: pageSize.value, search: search.value || undefined, status: status.value || undefined }));
const { data, isLoading, isError } = useQuery({ queryKey: computed(() => ['suppliers', params.value]), queryFn: () => supplierService.list(params.value) });
function reset(s?: Supplier) { editing.value = s ?? null; form.value = { code: s?.code ?? '', name: s?.name ?? '', contactPerson: s?.contactPerson ?? '', phone: s?.phone ?? '', email: s?.email ?? '', address: s?.address ?? '', notes: s?.notes ?? '' }; open.value = true; }
const saveMutation = useMutation({ mutationFn: () => editing.value ? supplierService.update(editing.value.id, form.value) : supplierService.create(form.value), onSuccess: () => { app.success(editing.value ? 'Supplier diperbarui' : 'Supplier dibuat'); open.value = false; void qc.invalidateQueries({ queryKey: ['suppliers'] }); }, onError: (e: Error) => app.error('Gagal menyimpan supplier', e.message) });
const archiveMutation = useMutation({ mutationFn: (id: string) => supplierService.archive(id), onSuccess: () => { app.success('Supplier dinonaktifkan'); archiving.value = null; void qc.invalidateQueries({ queryKey: ['suppliers'] }); }, onError: (e: Error) => app.error('Gagal menonaktifkan supplier', e.message) });
const columns: TableColumn[] = [{ key: 'code', label: 'Kode', width: '100px' }, { key: 'name', label: 'Nama Supplier' }, { key: 'contactPerson', label: 'Kontak' }, { key: 'phone', label: 'Telepon' }, { key: 'productCount', label: 'Produk', align: 'right' }, { key: 'purchaseOrderCount', label: 'PO', align: 'right' }, { key: 'status', label: 'Status', sortable: false }, { key: 'actions', label: '', sortable: false, width: '90px' }];
function save() { if (form.value.code.trim().length < 2 || form.value.name.trim().length < 2) { app.error('Data belum lengkap', 'Kode dan nama supplier minimal 2 karakter.'); return; } saveMutation.mutate(); }
</script>

<template>
  <div class="space-y-5"><div class="flex flex-wrap items-end justify-between gap-4"><div><h1 class="text-xl font-semibold text-slate-900">Supplier</h1><p class="mt-1 text-sm text-slate-500">Kelola mitra pemasok dan informasi kontak.</p></div><Button v-if="auth.isPurchasing || auth.isSuperAdmin" variant="primary" @click="reset()"><Plus :size="15" /> Tambah Supplier</Button></div>
    <Card :padding="false" class="p-4"><div class="flex flex-wrap gap-3"><div class="relative min-w-56 flex-1"><Search :size="15" class="absolute left-3 top-3 text-slate-400"/><Input v-model="search" class="pl-9" placeholder="Cari kode, nama, atau kontak..." @update:model-value="page = 1" /></div><select v-model="status" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs" @change="page = 1"><option value="ACTIVE">Aktif</option><option value="INACTIVE">Nonaktif</option></select></div></Card>
    <div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat supplier.</div>
    <DataTable :columns="columns" :rows="data?.items ?? []" :total="data?.meta.total ?? 0" :page="page" :page-size="pageSize" :loading="isLoading" empty-title="Supplier tidak ditemukan" @update:page="page = $event" @update:page-size="pageSize = $event"><template #cell-code="{ row }"><span class="font-mono text-xs font-semibold text-blue-700">{{ row.code }}</span></template><template #cell-name="{ row }"><button class="text-left font-medium text-slate-800 hover:text-blue-600" @click="router.push({ name: 'supplier-detail', params: { id: row.id } })">{{ row.name }}</button><p class="text-[10px] text-slate-400">{{ row.email ?? 'Email belum dicatat' }}</p></template><template #cell-productCount="{ row }">{{ formatNumber(row.productCount as number) }}</template><template #cell-purchaseOrderCount="{ row }">{{ formatNumber(row.purchaseOrderCount as number) }}</template><template #cell-status="{ row }"><Badge :value="row.status as string" /></template><template #cell-actions="{ row }"><div v-if="auth.isPurchasing || auth.isSuperAdmin" class="flex justify-end"><Button variant="ghost" size="sm" aria-label="Nonaktifkan supplier" @click="archiving = row as unknown as Supplier"><Archive :size="15" /></Button></div></template></DataTable>
    <Dialog v-model:open="open" :title="editing ? 'Ubah Supplier' : 'Tambah Supplier'" size="lg"><form class="space-y-4" @submit.prevent="save"><div class="grid gap-4 sm:grid-cols-2"><Field label="Kode" required><Input v-model="form.code" /></Field><Field label="Nama" required><Input v-model="form.name" /></Field><Field label="Kontak person"><Input v-model="form.contactPerson" /></Field><Field label="Telepon"><Input v-model="form.phone" /></Field><Field label="Email"><Input v-model="form.email" type="email" /></Field><Field label="Alamat"><Input v-model="form.address" /></Field></div><Field label="Catatan"><textarea v-model="form.notes" rows="2" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></Field><div class="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button variant="outline" @click="open = false">Batal</Button><Button type="submit" variant="primary" :loading="saveMutation.isPending.value">Simpan Supplier</Button></div></form></Dialog>
    <ConfirmDialog :open="Boolean(archiving)" title="Nonaktifkan supplier?" :message="`${archiving?.name ?? ''} tidak tersedia untuk pesanan baru. Riwayat PO tetap disimpan.`" confirm-label="Nonaktifkan" danger :loading="archiveMutation.isPending.value" @update:open="!$event && (archiving = null)" @confirm="archiving && archiveMutation.mutate(archiving.id)" />
  </div>
</template>
