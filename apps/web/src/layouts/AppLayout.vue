<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ChevronDown,
  ClipboardList,
  FileBarChart,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings2,
  ShoppingCart,
  Truck,
  UserCircle2,
  Warehouse,
  X,
} from 'lucide-vue-next';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui';
import type { RoleName } from '@stockpilot/api-contracts';
import { branchService } from '@/services';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { cn } from '@/utils/cn';
import ToastHost from '@/components/ui/ToastHost.vue';

const route = useRoute();
const router = useRouter();
const app = useAppStore();
const auth = useAuthStore();

const navGroups = [
  {
    label: 'Utama',
    items: [
      { name: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
      { name: 'inventory', label: 'Stok', icon: Boxes },
      { name: 'products', label: 'Produk', icon: Package },
      { name: 'movements', label: 'Pergerakan Stok', icon: BarChart3 },
    ],
  },
  {
    label: 'Operasional',
    items: [
      { name: 'transfers', label: 'Transfer Cabang', icon: ArrowLeftRight },
      { name: 'purchase-orders', label: 'Purchase Order', icon: ShoppingCart },
      { name: 'suppliers', label: 'Supplier', icon: Truck },
    ],
  },
  {
    label: 'Intelijen & Data',
    items: [
      { name: 'intelligence', label: 'Stock Intelligence', icon: ClipboardList },
      { name: 'reports', label: 'Laporan', icon: FileBarChart },
      { name: 'imports', label: 'Impor & Ekspor', icon: FileSpreadsheet, roles: ['SUPER_ADMIN', 'PURCHASING_MANAGER', 'BRANCH_MANAGER', 'WAREHOUSE_STAFF'] as RoleName[] },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { name: 'audit-logs', label: 'Log Aktivitas', icon: ScrollText },
      { name: 'administration', label: 'Administrasi', icon: Settings2, roles: ['SUPER_ADMIN'] as RoleName[] },
    ],
  },
];

const visibleGroups = computed(() =>
  navGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.roles || (auth.user && item.roles.includes(auth.user.role))) }))
    .filter((group) => group.items.length),
);

const { data: branches } = useQuery({
  queryKey: ['branch-options'],
  queryFn: () => branchService.options(),
  staleTime: 5 * 60_000,
});

onMounted(() => {
  if (!app.selectedBranchId && branches.value?.length) app.setBranch(branches.value[0]!.id);
});

async function logout() {
  await auth.logout();
  app.setBranch('');
  await router.push({ name: 'login' });
}

function navigate(name: string) {
  void router.push({ name });
  app.mobileSidebarOpen = false;
}
</script>

<template>
  <div class="min-h-screen bg-[#f7f8fb] text-slate-900">
    <aside
      :class="[
        'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white transition-all duration-200',
        app.sidebarCollapsed ? 'w-[76px]' : 'w-[244px]',
        app.mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      ]"
    >
      <div class="flex h-16 items-center gap-2.5 border-b border-slate-100 px-4">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
          <Warehouse :size="19" />
        </div>
        <div v-if="!app.sidebarCollapsed" class="min-w-0">
          <p class="truncate text-sm font-bold tracking-tight">StockPilot</p>
          <p class="truncate text-[10px] text-slate-400">Inventory intelligence</p>
        </div>
        <button class="ml-auto hidden text-slate-400 hover:text-slate-700 lg:block" @click="app.toggleSidebar()">
          <PanelLeftOpen v-if="app.sidebarCollapsed" :size="17" />
          <PanelLeftClose v-else :size="17" />
        </button>
        <button class="ml-auto text-slate-400 lg:hidden" @click="app.mobileSidebarOpen = false"><X :size="18" /></button>
      </div>

      <nav class="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        <div v-for="group in visibleGroups" :key="group.label">
          <p v-if="!app.sidebarCollapsed" class="mb-2 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {{ group.label }}
          </p>
          <div class="space-y-0.5">
            <button
              v-for="item in group.items"
              :key="item.name"
              :title="app.sidebarCollapsed ? item.label : undefined"
              :class="[
                'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition',
                route.name === item.name
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              ]"
              @click="navigate(item.name)"
            >
              <component :is="item.icon" :size="17" class="shrink-0" />
              <span v-if="!app.sidebarCollapsed" class="truncate">{{ item.label }}</span>
            </button>
          </div>
        </div>
      </nav>

      <div v-if="!app.sidebarCollapsed" class="border-t border-slate-100 p-4">
        <div class="rounded-lg bg-slate-50 p-3">
          <p class="text-[11px] font-semibold text-slate-700">Demo environment</p>
          <p class="mt-1 text-[10px] leading-relaxed text-slate-500">Data sintetis untuk keperluan demonstrasi.</p>
        </div>
      </div>
    </aside>

    <div v-if="app.mobileSidebarOpen" class="fixed inset-0 z-30 bg-slate-950/30 lg:hidden" @click="app.mobileSidebarOpen = false" />

    <div :class="['transition-all duration-200', app.sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[244px]']">
      <header class="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:px-6">
        <button class="text-slate-500 lg:hidden" @click="app.mobileSidebarOpen = true"><Menu :size="20" /></button>
        <div class="min-w-0 flex-1">
          <p class="text-[11px] font-medium text-slate-400">StockPilot / {{ String(route.meta.title ?? '') }}</p>
          <h2 class="truncate text-sm font-semibold text-slate-800">{{ String(route.meta.title ?? 'Ringkasan') }}</h2>
        </div>

        <div class="hidden items-center gap-2 sm:flex">
          <Warehouse :size="15" class="text-slate-400" />
          <select
            :value="app.selectedBranchId"
            class="h-9 max-w-52 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            @change="app.setBranch(($event.target as HTMLSelectElement).value)"
          >
            <option value="">Semua cabang</option>
            <option v-for="branch in branches ?? []" :key="branch.id" :value="branch.id">{{ branch.code }} · {{ branch.name }}</option>
          </select>
        </div>

        <DropdownMenuRoot>
          <DropdownMenuTrigger as-child>
            <button class="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 transition hover:bg-slate-50">
              <div class="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                {{ auth.user?.fullName.charAt(0) }}
              </div>
              <div class="hidden text-left md:block">
                <p class="text-xs font-semibold text-slate-800">{{ auth.user?.fullName }}</p>
                <p class="text-[10px] text-slate-400">{{ auth.user?.role.replaceAll('_', ' ') }}</p>
              </div>
              <ChevronDown :size="14" class="text-slate-400" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              side="bottom"
              align="end"
              :side-offset="6"
              class="z-50 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
            >
              <DropdownMenuItem class="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-700 outline-none data-[highlighted]:bg-slate-50" @click="navigate('profile')">
                <UserCircle2 :size="15" /> Profil Saya
              </DropdownMenuItem>
              <DropdownMenuItem class="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-600 outline-none data-[highlighted]:bg-rose-50" @click="logout">
                <LogOut :size="15" /> Keluar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </header>

      <main class="mx-auto max-w-[1600px] space-y-5 p-4 md:p-6">
        <RouterView v-slot="{ Component }">
          <Transition name="page" mode="out-in">
            <component :is="Component" :key="route.fullPath" />
          </Transition>
        </RouterView>
      </main>
    </div>

    <ToastHost />
  </div>
</template>

<style scoped>
.page-enter-active,
.page-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.page-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.page-leave-to {
  opacity: 0;
}
</style>
