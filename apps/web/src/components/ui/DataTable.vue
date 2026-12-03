<script setup lang="ts" generic="T extends object">
import { computed } from 'vue';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, Inbox } from 'lucide-vue-next';
import { cn } from '@/utils/cn';
import { formatNumber } from '@/utils/format';
import Skeleton from './Skeleton.vue';
import EmptyState from './EmptyState.vue';

export interface TableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  width?: string;
}

const props = withDefaults(
  defineProps<{
    columns: TableColumn[];
    rows: T[];
    total?: number;
    page?: number;
    pageSize?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    loading?: boolean;
    emptyTitle?: string;
    emptyDescription?: string;
    dense?: boolean;
  }>(),
  {
    total: 0,
    page: 1,
    pageSize: 20,
    sortBy: '',
    sortOrder: 'desc',
    loading: false,
    emptyTitle: 'Belum ada data',
    emptyDescription: 'Data akan muncul di sini setelah tersedia.',
    dense: false,
  },
);

const emit = defineEmits<{
  'update:page': [page: number];
  'update:pageSize': [size: number];
  'update:sort': [value: { key: string; order: 'asc' | 'desc' } | null];
}>();

const totalPages = computed(() => Math.max(1, Math.ceil((props.total || props.rows.length) / props.pageSize)));
const rangeStart = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1));
const rangeEnd = computed(() => Math.min(props.total, props.page * props.pageSize));

function fallbackValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function valueFor(row: T, key: string): unknown {
  return (row as Record<string, unknown>)[key];
}

function rowKey(row: T, index: number): string {
  return String((row as { id?: unknown }).id ?? index);
}

function toggleSort(key: string) {
  if (props.sortBy !== key) emit('update:sort', { key, order: 'asc' });
  else if (props.sortOrder === 'asc') emit('update:sort', { key, order: 'desc' });
  else emit('update:sort', null);
}
</script>

<template>
  <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
    <div class="overflow-x-auto">
      <table class="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead>
          <tr
            v-for="headerGroup in [columns]"
            :key="'headers'"
            class="border-b border-slate-200 bg-slate-50/80"
          >
            <th
              v-for="column in headerGroup"
              :key="column.key"
              :class="[
                'whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500',
                column.align === 'right' && 'text-right',
                column.align === 'center' && 'text-center',
              ]"
              :style="column.width ? { width: column.width } : {}"
            >
              <button
                v-if="column.sortable !== false"
                type="button"
                class="inline-flex items-center gap-1 transition hover:text-slate-800"
                @click="toggleSort(column.key)"
              >
                {{ column.label }}
                <ChevronUp v-if="sortBy === column.key && sortOrder === 'asc'" :size="13" />
                <ChevronDown v-else-if="sortBy === column.key && sortOrder === 'desc'" :size="13" />
                <ChevronsUpDown v-else :size="13" class="opacity-40" />
              </button>
              <span v-else>{{ column.label }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-if="loading">
            <tr v-for="n in 6" :key="`skeleton-${n}`" class="border-b border-slate-100">
              <td v-for="column in columns" :key="column.key" class="px-4 py-3">
                <Skeleton class="h-4" :class="n % 2 === 0 ? 'w-3/4' : 'w-1/2'" />
              </td>
            </tr>
          </template>
          <template v-else-if="rows.length">
            <tr
              v-for="(row, rowIndex) in rows"
              :key="rowKey(row, rowIndex)"
              class="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/70"
              :class="dense ? 'py-1' : ''"
            >
              <td
                v-for="column in columns"
                :key="`${rowKey(row, rowIndex)}-${column.key}`"
                :class="[
                  'px-4 text-slate-700',
                  dense ? 'py-2' : 'py-3',
                  column.align === 'right' && 'text-right tabular-nums',
                  column.align === 'center' && 'text-center',
                ]"
              >
                <slot
                  :name="`cell-${column.key}`"
                  :row="row"
                  :value="valueFor(row, column.key)"
                  :cell="{ column: { id: column.key }, getValue: () => valueFor(row, column.key) }"
                >
                  {{ fallbackValue(valueFor(row, column.key)) }}
                </slot>
              </td>
            </tr>
          </template>
          <tr v-else>
            <td :colspan="columns.length">
              <EmptyState :title="emptyTitle" :description="emptyDescription" :icon="Inbox">
                <slot name="empty-action" />
              </EmptyState>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div
      v-if="!loading && total > 0"
      class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-500"
    >
      <span>Menampilkan {{ rangeStart }}–{{ rangeEnd }} dari {{ formatNumber(total) }} data</span>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="rounded-md border border-slate-200 bg-white p-1.5 transition hover:bg-slate-100 disabled:opacity-40"
          :disabled="page <= 1"
          @click="emit('update:page', page - 1)"
        >
          <ChevronLeft :size="15" />
        </button>
        <span class="min-w-16 text-center font-medium text-slate-700">{{ page }} / {{ totalPages }}</span>
        <button
          type="button"
          class="rounded-md border border-slate-200 bg-white p-1.5 transition hover:bg-slate-100 disabled:opacity-40"
          :disabled="page >= totalPages"
          @click="emit('update:page', page + 1)"
        >
          <ChevronRight :size="15" />
        </button>
      </div>
    </div>
  </div>
</template>
