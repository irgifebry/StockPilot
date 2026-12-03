<script setup lang="ts">
import { ref, watch } from 'vue';
import Dialog from './Dialog.vue';
import Button from './Button.vue';

const props = defineProps<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}>();
const emit = defineEmits<{ 'update:open': [value: boolean]; confirm: [] }>();
const internal = ref(props.open);
watch(
  () => props.open,
  (value) => (internal.value = value),
);
watch(internal, (value) => emit('update:open', value));
</script>

<template>
  <Dialog v-model:open="internal" :title="title" size="sm">
    <p class="text-sm leading-relaxed text-slate-600">{{ message }}</p>
    <template #footer>
      <Button variant="outline" @click="internal = false">Batal</Button>
      <Button :variant="danger ? 'danger' : 'primary'" :loading="loading" @click="emit('confirm')">
        {{ confirmLabel ?? 'Konfirmasi' }}
      </Button>
    </template>
  </Dialog>
</template>
