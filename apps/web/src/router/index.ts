import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import type { RoleName } from '@stockpilot/api-contracts';
import { useAuthStore } from '@/stores/auth';

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/pages/LoginPage.vue'),
    meta: { public: true, title: 'Masuk' },
  },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    redirect: '/overview',
    children: [
      {
        path: 'overview',
        name: 'overview',
        component: () => import('@/pages/OverviewPage.vue'),
        meta: { title: 'Ringkasan' },
      },
      {
        path: 'inventory',
        name: 'inventory',
        component: () => import('@/pages/InventoryPage.vue'),
        meta: { title: 'Stok' },
      },
      {
        path: 'products',
        name: 'products',
        component: () => import('@/pages/ProductsPage.vue'),
        meta: { title: 'Produk' },
      },
      {
        path: 'products/:id',
        name: 'product-detail',
        component: () => import('@/pages/ProductDetailPage.vue'),
        meta: { title: 'Detail Produk' },
      },
      {
        path: 'movements',
        name: 'movements',
        component: () => import('@/pages/MovementsPage.vue'),
        meta: { title: 'Pergerakan Stok' },
      },
      {
        path: 'transfers',
        name: 'transfers',
        component: () => import('@/pages/TransfersPage.vue'),
        meta: { title: 'Transfer Cabang' },
      },
      {
        path: 'transfers/:id',
        name: 'transfer-detail',
        component: () => import('@/pages/TransferDetailPage.vue'),
        meta: { title: 'Detail Transfer' },
      },
      {
        path: 'purchase-orders',
        name: 'purchase-orders',
        component: () => import('@/pages/PurchaseOrdersPage.vue'),
        meta: { title: 'Purchase Order' },
      },
      {
        path: 'purchase-orders/:id',
        name: 'purchase-order-detail',
        component: () => import('@/pages/PurchaseOrderDetailPage.vue'),
        meta: { title: 'Detail Purchase Order' },
      },
      {
        path: 'suppliers',
        name: 'suppliers',
        component: () => import('@/pages/SuppliersPage.vue'),
        meta: { title: 'Supplier' },
      },
      {
        path: 'suppliers/:id',
        name: 'supplier-detail',
        component: () => import('@/pages/SupplierDetailPage.vue'),
        meta: { title: 'Detail Supplier' },
      },
      {
        path: 'intelligence',
        name: 'intelligence',
        component: () => import('@/pages/StockIntelligencePage.vue'),
        meta: { title: 'Stock Intelligence' },
      },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('@/pages/ReportsPage.vue'),
        meta: { title: 'Laporan' },
      },
      {
        path: 'imports',
        name: 'imports',
        component: () => import('@/pages/ImportsPage.vue'),
        meta: { title: 'Impor & Ekspor', roles: ['SUPER_ADMIN', 'PURCHASING_MANAGER', 'BRANCH_MANAGER', 'WAREHOUSE_STAFF'] as RoleName[] },
      },
      {
        path: 'audit-logs',
        name: 'audit-logs',
        component: () => import('@/pages/AuditLogsPage.vue'),
        meta: { title: 'Log Aktivitas' },
      },
      {
        path: 'administration',
        name: 'administration',
        component: () => import('@/pages/AdministrationPage.vue'),
        meta: { title: 'Administrasi', roles: ['SUPER_ADMIN'] as RoleName[] },
      },
      {
        path: 'profile',
        name: 'profile',
        component: () => import('@/pages/ProfilePage.vue'),
        meta: { title: 'Profil Saya' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/pages/NotFoundPage.vue'),
    meta: { public: true, title: 'Halaman Tidak Ditemukan' },
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.initialized) await auth.initialize();
  if (to.meta.public) {
    if (to.name === 'login' && auth.isAuthenticated) return { name: 'overview' };
    return true;
  }
  if (!auth.isAuthenticated) return { name: 'login', query: { redirect: to.fullPath } };
  const roles = to.meta.roles as RoleName[] | undefined;
  if (roles?.length && !roles.includes(auth.user!.role)) return { name: 'overview' };
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${String(to.meta.title)} · StockPilot` : 'StockPilot';
});
