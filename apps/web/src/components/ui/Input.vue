<script setup lang="ts">
import { cn } from '@/utils/cn';
defineProps<{ modelValue?: string | number; type?: string; placeholder?: string; disabled?: boolean; class?: string; min?: string | number; step?: string | number }>();
defineEmits<{ 'update:modelValue': [value: string] }>();
</script>

<template>
  <input
    :type="type ?? 'text'"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    :min="min"
    :step="step"
    :class="cn('h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:bg-slate-50 disabled:text-slate-400', $props.class)"
    @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
</template>
