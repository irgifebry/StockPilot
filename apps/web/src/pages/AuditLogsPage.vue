<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import { Search, ShieldCheck } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import Badge from '@/components/ui/Badge.vue';
import DataTable, { type TableColumn } from '@/components/ui/DataTable.vue';
import { auditService } from '@/services';
import { useAuthStore } from '@/stores/auth';
import { formatDateTime } from '@/utils/format';

const auth = useAuthStore(); const search = ref(''); const action = ref(''); const entityType = ref(''); const from = ref(''); const to = ref(''); const page = ref(1); const pageSize = ref(25);
const params = computed(() => ({ search: search.value || undefined, action: action.value || undefined, entityType: entityType.value || undefined, from: from.value || undefined, to: to.value || undefined, page: page.value, pageSize: pageSize.value }));
const { data, isLoading, isError } = useQuery({ queryKey: computed(() => ['audit-logs', params.value]), queryFn: () => auditService.list(params.value) });
const columns: TableColumn[] = [{ key: 'createdAt', label: 'Waktu', width: '155px' }, { key: 'user', label: 'Pengguna' }, { key: 'action', label: 'Aksi', sortable: false }, { key: 'entityType', label: 'Objek' }, { key: 'description', label: 'Keterangan' }, { key: 'ipAddress', label: 'IP', width: '130px' }];
</script>

<template><div class="space-y-5"><div><h1 class="text-xl font-semibold text-slate-900">Log Aktivitas</h1><p class="mt-1 text-sm text-slate-500">Catatan audit bersifat baca-saja. Pengguna cabang hanya melihat aktivitas miliknya.</p></div><Card :padding="false" class="p-4"><div class="flex flex-wrap gap-3"><div class="relative min-w-56 flex-1"><Search :size="15" class="absolute left-3 top-3 text-slate-400"/><Input v-model="search" class="pl-9" placeholder="Cari deskripsi atau objek..." @update:model-value="page = 1"/></div><Input v-model="action" class="w-36" placeholder="Aksi" @update:model-value="page = 1"/><Input v-model="entityType" class="w-40" placeholder="Jenis objek" @update:model-value="page = 1"/><input v-model="from" type="date" class="h-9 rounded-lg border border-slate-200 px-3 text-xs" @change="page = 1"/><input v-model="to" type="date" class="h-9 rounded-lg border border-slate-200 px-3 text-xs" @change="page = 1"/></div></Card><div v-if="isError" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">Gagal memuat log aktivitas.</div><DataTable :columns="columns" :rows="data?.items ?? []" :total="data?.meta.total ?? 0" :page="page" :page-size="pageSize" :loading="isLoading" dense empty-title="Tidak ada aktivitas" @update:page="page = $event" @update:page-size="pageSize = $event"><template #cell-createdAt="{ row }">{{ formatDateTime(row.createdAt as string) }}</template><template #cell-user="{ row }"><p class="text-xs font-medium">{{ row.user?.fullName ?? 'Sistem' }}</p><p class="text-[10px] text-slate-400">{{ row.user?.email ?? '' }}</p></template><template #cell-action="{ row }"><Badge :value="row.action as string"/></template><template #cell-entityType="{ row }"><span class="text-xs">{{ row.entityType }}<span v-if="row.entityId" class="block font-mono text-[9px] text-slate-400">{{ row.entityId }}</span></span></template><template #cell-description="{ row }"><span class="max-w-md text-xs text-slate-600">{{ row.description ?? '—' }}</span></template></DataTable><Card class="flex items-center gap-2"><ShieldCheck :size="16" class="text-slate-500"/><p class="text-xs text-slate-500">{{ auth.isSuperAdmin || auth.isPurchasing ? 'Data mencakup aktivitas yang tersedia dalam cakupan organisasi.' : 'API membatasi hasil ke aktivitas akun Anda.' }}</p></Card></div></template>
