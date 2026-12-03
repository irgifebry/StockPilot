import { api } from '@/api/client';
import type {
  AnalyticsRules,
  Branch,
  BranchComparisonItem,
  BranchOption,
  Category,
  DashboardData,
  ImportPreview,
  ImportSummary,
  InventoryItem,
  Movement,
  MovementAnalysisData,
  Paginated,
  PaginationParams,
  Product,
  ProductDetail,
  PurchaseOrder,
  PurchaseOrderListItem,
  ReorderData,
  Supplier,
  SupplierDetail,
  Transfer,
  TransferListItem,
  UserBrief,
  ValuationData,
  AuditLog,
} from '@stockpilot/api-contracts';

type Params = Record<string, unknown>;

export const authService = {
  login: (email: string, password: string) =>
    api.post<{ user: UserBrief; tokens: { accessToken: string; refreshToken: string; expiresIn: number } }>('/auth/login', { email, password }),
  me: () => api.get<UserBrief>('/auth/me'),
  logout: () => api.post<{ message: string }>('/auth/logout'),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.patch<{ message: string }>('/auth/password', { currentPassword, newPassword }),
};

export const branchService = {
  list: (params: Params = {}) => api.get<Paginated<Branch>>('/branches', params),
  options: () => api.get<BranchOption[]>('/branches/options'),
  get: (id: string) => api.get<Branch>(`/branches/${id}`),
  create: (body: Params) => api.post<Branch>('/branches', body),
  update: (id: string, body: Params) => api.patch<Branch>(`/branches/${id}`, body),
  assignUsers: (id: string, body: Params) => api.put<{ message: string }>(`/branches/${id}/users`, body),
  archive: (id: string) => api.delete<{ message: string }>(`/branches/${id}`),
};

export const categoryService = {
  list: (params: Params = {}) => api.get<Paginated<Category>>('/categories', params),
  options: () => api.get<Category[]>('/categories/options'),
  create: (body: Params) => api.post<Category>('/categories', body),
  update: (id: string, body: Params) => api.patch<Category>(`/categories/${id}`, body),
  remove: (id: string) => api.delete<{ message: string }>(`/categories/${id}`),
};

export const productService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<Product>>('/products', params),
  options: () => api.get<Array<{ id: string; sku: string; name: string; unitOfMeasure: string; categoryId: string; averageCost: number }>>('/products/options'),
  get: (id: string) => api.get<ProductDetail>(`/products/${id}`),
  create: (body: Params) => api.post<Product>('/products', body),
  update: (id: string, body: Params) => api.patch<Product>(`/products/${id}`, body),
  archive: (id: string) => api.delete<{ message: string }>(`/products/${id}`),
};

export const inventoryService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<InventoryItem>>('/inventory', params),
  get: (branchId: string, productId: string) => api.get<InventoryItem | null>(`/inventory/${branchId}/${productId}`),
  valuation: (params: Params = {}) => api.get<ValuationData>('/inventory/valuation', params),
  adjust: (body: Params) =>
    api.post<{ id: string; transactionNumber: string; quantity: number; resultingStock: number }>('/inventory/adjustments', body),
  opname: (body: Params) => api.post<{ adjusted: number }>('/inventory/opname', body),
};

export const movementService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<Movement>>('/movements', params),
  get: (id: string) => api.get<Movement>(`/movements/${id}`),
};

export const transferService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<TransferListItem>>('/transfers', params),
  get: (id: string) => api.get<Transfer>(`/transfers/${id}`),
  create: (body: Params) => api.post<Transfer>('/transfers', body),
  update: (id: string, body: Params) => api.patch<Transfer>(`/transfers/${id}`, body),
  submit: (id: string) => api.post<Transfer>(`/transfers/${id}/submit`),
  approve: (id: string) => api.post<Transfer>(`/transfers/${id}/approve`),
  dispatch: (id: string) => api.post<Transfer>(`/transfers/${id}/dispatch`),
  receive: (id: string, body: Params) => api.post<Transfer>(`/transfers/${id}/receive`, body),
  cancel: (id: string) => api.post<Transfer>(`/transfers/${id}/cancel`),
};

export const supplierService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<Supplier>>('/suppliers', params),
  options: () => api.get<BranchOption[]>('/suppliers/options'),
  get: (id: string) => api.get<SupplierDetail>(`/suppliers/${id}`),
  create: (body: Params) => api.post<SupplierDetail>('/suppliers', body),
  update: (id: string, body: Params) => api.patch<SupplierDetail>(`/suppliers/${id}`, body),
  archive: (id: string) => api.delete<{ message: string }>(`/suppliers/${id}`),
  upsertProduct: (id: string, body: Params) => api.post<Params>(`/suppliers/${id}/products`, body),
  priceHistory: (id: string, productId: string) => api.get<Array<{ id: string; price: number; effectiveFrom: string }>>(`/suppliers/${id}/products/${productId}/price-history`),
  recordPrice: (id: string, productId: string, body: Params) => api.post<Params>(`/suppliers/${id}/products/${productId}/price-history`, body),
  compare: (productId: string) => api.get<Params>(`/suppliers/compare/${productId}`),
};

export const purchaseOrderService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<PurchaseOrderListItem>>('/purchase-orders', params),
  get: (id: string) => api.get<PurchaseOrder>(`/purchase-orders/${id}`),
  create: (body: Params) => api.post<PurchaseOrder>('/purchase-orders', body),
  update: (id: string, body: Params) => api.patch<PurchaseOrder>(`/purchase-orders/${id}`, body),
  submit: (id: string) => api.post<PurchaseOrder>(`/purchase-orders/${id}/submit`),
  cancel: (id: string) => api.post<PurchaseOrder>(`/purchase-orders/${id}/cancel`),
  receive: (id: string, body: Params) => api.post<PurchaseOrder>(`/purchase-orders/${id}/receive`, body),
};

export const analyticsService = {
  dashboard: (params: Params = {}) => api.get<DashboardData>('/analytics/dashboard', params),
  movement: (kind: 'fast-moving' | 'slow-moving', params: Params = {}) => api.get<MovementAnalysisData>(`/analytics/${kind}`, params),
  reorder: (params: Params = {}) => api.get<ReorderData>('/analytics/reorder-recommendations', params),
  rules: () => api.get<AnalyticsRules>('/analytics/config'),
  branches: (params: Params = {}) => api.get<BranchComparisonItem[]>('/analytics/branch-comparison', params),
};

export const importService = {
  templates: () => api.get<Array<{ kind: string; fileName: string; columns: string[]; example: string[] }>>('/imports/templates'),
  preview: (kind: 'products' | 'inventory', file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.upload<ImportPreview>(`/imports/${kind}`, form);
  },
  commit: (kind: 'products' | 'inventory', file: File) => {
    const form = new FormData();
    form.append('file', file);
    form.append('confirmed', 'true');
    return api.upload<ImportSummary>(`/imports/${kind}`, form);
  },
  downloadTemplate: (kind: string) => api.download(`/imports/templates/${kind}`),
};

export const exportService = {
  download: (kind: string, format: 'csv' | 'xlsx', params: Params = {}) =>
    api.download(`/exports/${kind}`, { ...params, format }),
};

export const userService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<UserBrief>>('/users', params),
  options: () => api.get<Array<{ id: string; fullName: string; email: string; role: string }>>('/users/options'),
  get: (id: string) => api.get<UserBrief>(`/users/${id}`),
  create: (body: Params) => api.post<UserBrief>('/users', body),
  update: (id: string, body: Params) => api.patch<UserBrief>(`/users/${id}`, body),
  deactivate: (id: string) => api.delete<{ message: string }>(`/users/${id}`),
};

export const auditService = {
  list: (params: PaginationParams & Params = {}) => api.get<Paginated<AuditLog>>('/audit-logs', params),
};
