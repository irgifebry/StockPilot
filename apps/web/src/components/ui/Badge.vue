<script setup lang="ts">
import { computed } from 'vue';
import { cn } from '@/utils/cn';
import { statusTone } from '@/utils/format';

const props = withDefaults(
  defineProps<{ value?: string; label?: string; tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }>(),
  {},
);

const resolvedTone = computed(() => props.tone ?? (props.value ? statusTone(props.value) : 'neutral'));
const toneClass = computed(
  () =>
    ({
      success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
      warning: 'bg-amber-50 text-amber-700 ring-amber-200',
      danger: 'bg-rose-50 text-rose-700 ring-rose-200',
      info: 'bg-blue-50 text-blue-700 ring-blue-200',
      neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
    })[resolvedTone.value],
);
</script>

<template>
  <span :class="cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', toneClass)">
    <slot>{{ label ?? value }}</slot>
  </span>
</template>
