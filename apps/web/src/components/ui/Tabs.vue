<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';
import { cn } from '@/utils/cn';

defineProps<{ modelValue: string; items: Array<{ value: string; label: string }> }>();
defineEmits<{ 'update:modelValue': [value: string] }>();
</script>

<template>
  <TabsRoot :model-value="modelValue" @update:model-value="$emit('update:modelValue', String($event))">
    <TabsList class="inline-flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
      <TabsTrigger
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        :class="cn('rounded-md px-3 py-1.5 text-xs font-medium text-slate-500 transition data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm')"
      >
        {{ item.label }}
      </TabsTrigger>
    </TabsList>
    <slot />
  </TabsRoot>
</template>
