<script setup lang="ts">
import { useRouter } from 'vue-router';
import { ArrowLeft, CircleHelp } from 'lucide-vue-next';
import Button from '@/components/ui/Button.vue';
const router = useRouter();
</script>

<template><main class="grid min-h-screen place-items-center bg-slate-50 p-6"><div class="max-w-md text-center"><CircleHelp :size="40" class="mx-auto text-slate-400"/><p class="mt-4 font-mono text-sm font-semibold text-blue-700">404</p><h1 class="mt-2 text-xl font-semibold text-slate-900">Halaman tidak ditemukan</h1><p class="mt-2 text-sm text-slate-500">Alamat ini tidak tersedia atau sudah dipindahkan.</p><Button class="mt-5" variant="primary" @click="router.push({ name: 'overview' })"><ArrowLeft :size="15"/> Kembali ke ringkasan</Button></div></main></template>
