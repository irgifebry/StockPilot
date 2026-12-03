<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import { Boxes, LockKeyhole, Mail, Warehouse } from 'lucide-vue-next';
import Input from '@/components/ui/Input.vue';
import Button from '@/components/ui/Button.vue';
import { useAuthStore } from '@/stores/auth';
import { useAppStore } from '@/stores/app';

const auth = useAuthStore();
const app = useAppStore();
const router = useRouter();
const route = useRoute();

const schema = toTypedSchema(
  z.object({
    email: z.string().min(1, 'Email wajib diisi').email('Format email tidak valid'),
    password: z.string().min(6, 'Kata sandi minimal 6 karakter'),
  }),
);
const { handleSubmit, defineField, errors, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: { email: '', password: '' },
});
const [email, emailAttrs] = defineField('email');
const [password, passwordAttrs] = defineField('password');

const submit = handleSubmit(async (values) => {
  const ok = await auth.login(values.email, values.password);
  if (ok) {
    app.success('Selamat datang kembali', `Masuk sebagai ${auth.user?.fullName}`);
    await router.push((route.query.redirect as string) || { name: 'overview' });
  } else {
    app.error('Login gagal', auth.error ?? 'Periksa email dan kata sandi Anda');
  }
});

function useDemo(role: 'super' | 'manager' | 'purchasing') {
  const map = {
    super: 'superadmin@stockpilot.demo',
    manager: 'manager.jkt@stockpilot.demo',
    purchasing: 'purchasing@stockpilot.demo',
  };
  email.value = map[role];
  password.value = 'Password123!';
}
</script>

<template>
  <div class="grid min-h-screen bg-white lg:grid-cols-[1.05fr_1fr]">
    <div class="relative hidden flex-col justify-between overflow-hidden bg-slate-950 px-12 py-12 text-white lg:flex">
      <div class="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-blue-600/20 blur-3xl" />
      <div class="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-indigo-500/10 blur-3xl" />
      <div class="relative flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
          <Warehouse :size="22" />
        </div>
        <div>
          <p class="text-lg font-bold tracking-tight">StockPilot</p>
          <p class="text-[11px] text-slate-400">Inventory intelligence for every branch</p>
        </div>
      </div>

      <div class="relative max-w-lg">
        <p class="mb-4 inline-flex rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-blue-200 ring-1 ring-white/10">
          MULTI-BRANCH INVENTORY PLATFORM
        </p>
        <h1 class="text-4xl font-semibold leading-tight tracking-tight">
          Satu pandangan stok untuk setiap cabang.
        </h1>
        <p class="mt-5 text-sm leading-relaxed text-slate-400">
          Pantau pergerakan barang, bandingkan harga supplier, dan ambil keputusan pembelian yang tepat dari satu ruang kerja.
        </p>
        <div class="mt-10 grid grid-cols-3 gap-4">
          <div class="rounded-xl border border-white/10 bg-white/5 p-4">
            <Boxes :size="18" class="text-blue-300" />
            <p class="mt-3 text-2xl font-semibold">120+</p>
            <p class="text-[11px] text-slate-400">Produk terpantau</p>
          </div>
          <div class="rounded-xl border border-white/10 bg-white/5 p-4">
            <Warehouse :size="18" class="text-emerald-300" />
            <p class="mt-3 text-2xl font-semibold">5</p>
            <p class="text-[11px] text-slate-400">Cabang terhubung</p>
          </div>
          <div class="rounded-xl border border-white/10 bg-white/5 p-4">
            <LockKeyhole :size="18" class="text-amber-300" />
            <p class="mt-3 text-2xl font-semibold">100%</p>
            <p class="text-[11px] text-slate-400">Transaksi tercatat</p>
          </div>
        </div>
      </div>
      <p class="relative text-[11px] text-slate-500">© 2026 StockPilot · Data demonstrasi sintetis</p>
    </div>

    <div class="flex items-center justify-center px-6 py-12">
      <div class="w-full max-w-sm">
        <div class="mb-8 flex items-center gap-2 lg:hidden">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white"><Warehouse :size="19" /></div>
          <p class="text-base font-bold">StockPilot</p>
        </div>
        <h2 class="text-2xl font-semibold tracking-tight text-slate-900">Masuk ke akun Anda</h2>
        <p class="mt-2 text-sm text-slate-500">Gunakan kredensial demo di bawah untuk menjelajah aplikasi.</p>

        <form class="mt-8 space-y-4" @submit="submit">
          <label class="block space-y-1.5">
            <span class="text-xs font-medium text-slate-700">Email</span>
            <div class="relative">
              <Mail :size="15" class="absolute left-3 top-3 text-slate-400" />
              <Input v-model="email" v-bind="emailAttrs" type="email" placeholder="nama@stockpilot.demo" class="pl-9" />
            </div>
            <span v-if="errors.email" class="text-xs text-rose-600">{{ errors.email }}</span>
          </label>
          <label class="block space-y-1.5">
            <span class="text-xs font-medium text-slate-700">Kata sandi</span>
            <div class="relative">
              <LockKeyhole :size="15" class="absolute left-3 top-3 text-slate-400" />
              <Input v-model="password" v-bind="passwordAttrs" type="password" placeholder="••••••••" class="pl-9" />
            </div>
            <span v-if="errors.password" class="text-xs text-rose-600">{{ errors.password }}</span>
          </label>
          <Button type="submit" variant="primary" size="lg" class="w-full" :loading="isSubmitting">Masuk</Button>
        </form>

        <div class="mt-8 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <p class="text-xs font-semibold text-slate-700">Akun demo</p>
          <p class="mt-1 text-[11px] text-slate-500">Klik untuk mengisi otomatis. Kata sandi: <span class="font-mono">Password123!</span></p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button class="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100" @click="useDemo('super')">Super Admin</button>
            <button class="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100" @click="useDemo('purchasing')">Purchasing</button>
            <button class="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100" @click="useDemo('manager')">Branch Manager</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
