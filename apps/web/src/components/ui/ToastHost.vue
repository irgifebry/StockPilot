<script setup lang="ts">
import { CheckCircle2, Info, X, XCircle } from 'lucide-vue-next';
import { useAppStore } from '@/stores/app';

const app = useAppStore();
const icons = { success: CheckCircle2, error: XCircle, info: Info };
const tones = {
  success: 'border-emerald-200 text-emerald-600',
  error: 'border-rose-200 text-rose-600',
  info: 'border-blue-200 text-blue-600',
};
</script>

<template>
  <div class="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-80 flex-col gap-2">
    <TransitionGroup name="toast">
      <div
        v-for="toast in app.toasts"
        :key="toast.id"
        class="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg"
      >
        <component :is="icons[toast.type]" :size="18" :class="tones[toast.type]" class="mt-0.5 shrink-0" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-slate-800">{{ toast.title }}</p>
          <p v-if="toast.message" class="mt-0.5 text-xs leading-relaxed text-slate-500">{{ toast.message }}</p>
        </div>
        <button class="text-slate-400 transition hover:text-slate-700" @click="app.dismiss(toast.id)">
          <X :size="15" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition: all 0.2s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
</style>
