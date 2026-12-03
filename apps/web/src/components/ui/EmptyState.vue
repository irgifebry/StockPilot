<script setup lang="ts">
import type { Component } from 'vue';
defineProps<{ icon?: Component; title: string; description?: string }>();
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
    <div class="mb-1 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
      <component :is="icon" v-if="icon" :size="20" />
    </div>
    <p class="text-sm font-semibold text-slate-700">{{ title }}</p>
    <p v-if="description" class="max-w-sm text-xs leading-relaxed text-slate-500">{{ description }}</p>
    <div class="mt-2"><slot /></div>
  </div>
</template>
