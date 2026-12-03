<script setup lang="ts">
import type { Component } from 'vue';
import { cn } from '@/utils/cn';

defineProps<{
  label: string;
  value: string;
  icon: Component;
  tone?: 'blue' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate';
  hint?: string;
}>();

const toneMap = {
  blue: 'bg-blue-50 text-blue-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  violet: 'bg-violet-50 text-violet-600',
  slate: 'bg-slate-100 text-slate-600',
};
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="truncate text-xs font-medium text-slate-500">{{ label }}</p>
        <p class="mt-2 truncate text-xl font-semibold tracking-tight text-slate-900">{{ value }}</p>
      </div>
      <div :class="cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', toneMap[tone ?? 'blue'])">
        <component :is="icon" :size="18" />
      </div>
    </div>
    <p v-if="hint" class="mt-2 text-[11px] text-slate-400">{{ hint }}</p>
  </div>
</template>
