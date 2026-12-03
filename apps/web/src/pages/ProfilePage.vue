<script setup lang="ts">
import { ref } from 'vue';
import { useMutation } from '@tanstack/vue-query';
import { KeyRound, UserCircle2 } from 'lucide-vue-next';
import Card from '@/components/ui/Card.vue';
import Button from '@/components/ui/Button.vue';
import Field from '@/components/ui/Field.vue';
import Input from '@/components/ui/Input.vue';
import { authService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore(); const app = useAppStore(); const currentPassword = ref(''); const newPassword = ref(''); const confirmPassword = ref('');
const mutation = useMutation({ mutationFn: () => authService.changePassword(currentPassword.value, newPassword.value), onSuccess: () => { app.success('Password diperbarui'); currentPassword.value = ''; newPassword.value = ''; confirmPassword.value = ''; }, onError: (e: Error) => app.error('Gagal mengubah password', e.message) });
function submit() { if (newPassword.value.length < 8) { app.error('Password terlalu pendek', 'Password baru minimal 8 karakter.'); return; } if (newPassword.value !== confirmPassword.value) { app.error('Konfirmasi tidak cocok', 'Masukkan password baru yang sama pada kedua kolom.'); return; } mutation.mutate(); }
</script>

<template><div class="mx-auto max-w-3xl space-y-5"><div><h1 class="text-xl font-semibold text-slate-900">Profil Saya</h1><p class="mt-1 text-sm text-slate-500">Informasi akun dan keamanan akses.</p></div><Card><div class="flex items-center gap-3 border-b border-slate-100 pb-4"><div class="rounded-xl bg-blue-50 p-3 text-blue-700"><UserCircle2 :size="22"/></div><div><h2 class="text-sm font-semibold">Informasi Pengguna</h2><p class="text-xs text-slate-500">Profil diatur oleh administrasi.</p></div></div><dl class="grid gap-4 pt-4 sm:grid-cols-2"><div><dt class="text-[11px] text-slate-400">Nama lengkap</dt><dd class="mt-1 text-sm font-medium">{{ auth.user?.fullName }}</dd></div><div><dt class="text-[11px] text-slate-400">Email</dt><dd class="mt-1 text-sm font-medium">{{ auth.user?.email }}</dd></div><div><dt class="text-[11px] text-slate-400">Peran</dt><dd class="mt-1 text-sm font-medium">{{ auth.user?.role.replaceAll('_', ' ') }}</dd></div><div><dt class="text-[11px] text-slate-400">Cabang</dt><dd class="mt-1 text-sm font-medium">{{ auth.user?.branches.map((b) => `${b.code} · ${b.name}`).join(', ') || 'Semua cabang' }}</dd></div></dl></Card><Card><div class="mb-4 flex items-center gap-3"><div class="rounded-xl bg-slate-100 p-3 text-slate-700"><KeyRound :size="20"/></div><div><h2 class="text-sm font-semibold">Ubah Password</h2><p class="text-xs text-slate-500">Gunakan password minimal 8 karakter.</p></div></div><form class="space-y-4" @submit.prevent="submit"><Field label="Password saat ini" required><Input v-model="currentPassword" type="password" autocomplete="current-password"/></Field><div class="grid gap-4 sm:grid-cols-2"><Field label="Password baru" required><Input v-model="newPassword" type="password" autocomplete="new-password"/></Field><Field label="Konfirmasi password baru" required><Input v-model="confirmPassword" type="password" autocomplete="new-password"/></Field></div><div class="flex justify-end"><Button type="submit" variant="primary" :loading="mutation.isPending.value">Ubah Password</Button></div></form></Card></div></template>
