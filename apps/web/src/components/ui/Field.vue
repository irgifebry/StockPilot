<script setup lang="ts">
defineProps<{ label: string; required?: boolean; hint?: string; error?: string }>();
</script>

<template>
  <label class="block space-y-1.5">
    <span class="text-xs font-medium text-slate-700">
      {{ label }} <span v-if="required" class="text-rose-500">*</span>
    </span>
    <slot />
    <span v-if="error" class="block text-xs text-rose-600">{{ error }}</span>
    <span v-else-if="hint" class="block text-xs text-slate-400">{{ hint }}</span>
  </label>
</template>
