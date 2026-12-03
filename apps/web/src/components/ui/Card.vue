<script setup lang="ts">
import { cn } from '@/utils/cn';
defineProps<{ class?: string; padding?: boolean }>();
</script>

<template>
  <div :class="cn('rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]', padding !== false && 'p-5', $props.class)">
    <slot />
  </div>
</template>
