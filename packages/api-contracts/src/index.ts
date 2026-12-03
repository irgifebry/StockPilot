/**
 * Shared API contracts for StockPilot.
 * These types mirror the OpenAPI schema produced by the NestJS backend.
 * Regenerate/modernise with `bun run contracts:generate` from the repository root.
 */

export type RoleName = 'SUPER_ADMIN' | 'PURCHASING_MANAGER' | 'BRANCH_MANAGER' | 'WAREHOUSE_STAFF' | 'VIEWER';
export type BranchStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type ProductStatus = 'ACTIVE' | 'ARCHIVED';
export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
export type MovementType =
  | 'OPENING_STOCK'
  | 'PURCHASE_RECEIVED'
  | 'SALES_OUT'
  | 'STOCK_ADJUSTMENT'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT'
  | 'CUSTOMER_RETURN'
  | 'SUPPLIER_RETURN';
export type TransferStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'IN_TRANSIT' | 'PARTIALLY_RECEIVED' | 'COMPLETED' | 'CANCELLED';
export type PurchaseOrderStatus = 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiFailure {
  success: false;
  error: { code: string; message: string; details?: unknown };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface Paginated<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface UserBrief {
  id: string;
  fullName: string;
  email: string;
  role: RoleName;
  branchIds: string[];
  branches: Array<{ id: string; code: string; name: string; isPrimary: boolean }>;
  phone?: string | null;
  isActive?: boolean;
}

export interface BranchOption {
  id: string;
  code: string;
  name: string;
  city?: string | null;
}

export interface Branch extends BranchOption {
  address: string | null;
  phone: string | null;
  email: string | null;
  managerName: string | null;
  status: BranchStatus;
  productCount: number;
  totalValue?: number;
  userCount?: number;
  users?: Array<{ userId: string; fullName: string; email: string; role: RoleName; isPrimary: boolean }>;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  productCount?: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  barcode: string | null;
  brand: string | null;
  categoryId: string;
  unitOfMeasure: string;
  description: string | null;
  averageCost: number;
  sellingPrice: number;
  minStock: number;
  targetStock: number;
  status: ProductStatus;
  totalStock?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDetail extends Product {
  category: Category | null;
  balances: Array<{
    branchId: string;
    branchCode: string;
    branchName: string;
    quantity: number;
    available: number;
    averageCost: number;
    value: number;
    lastMovementAt: string | null;
  }>;
  suppliers: Array<{
    supplierId: string;
    supplierName: string;
    supplierCode: string;
    purchasePrice: number;
    minOrderQuantity: number;
    leadTimeDays: number;
    isPreferred: boolean;
  }>;
  policies: Array<{ branchId: string; branchName: string; safetyStock: number; targetStock: number; leadTimeDays: number | null }>;
  movementCount: number;
}

export interface InventoryItem {
  id: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  productId: string;
  sku: string;
  productName: string;
  brand: string | null;
  category: Category | null;
  unitOfMeasure: string;
  quantity: number;
  available: number;
  reserved: number;
  incoming: number;
  averageCost: number;
  value: number;
  minStock: number;
  targetStock: number;
  status: StockStatus;
  lastMovementAt: string | null;
}

export interface Movement {
  id: string;
  transactionNumber: string;
  productId: string;
  productSku: string;
  productName: string;
  unitOfMeasure: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  movementType: MovementType;
  quantity: number;
  previousStock: number;
  resultingStock: number;
  unitCost: number;
  referenceNumber: string | null;
  notes: string | null;
  movementDate: string;
  createdAt: string;
  createdByName: string;
}

export interface TransferItem {
  id: string;
  product: { id: string; sku: string; name: string; unitOfMeasure: string };
  requestedQuantity: number;
  dispatchedQuantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  unitCost: number;
  notes?: string | null;
}

export interface Transfer {
  id: string;
  transferNumber: string;
  status: TransferStatus;
  sourceBranch: BranchOption;
  destinationBranch: BranchOption;
  requestedBy: { id: string; fullName: string };
  approvedBy: { id: string; fullName: string } | null;
  notes: string | null;
  approvedAt: string | null;
  dispatchedAt: string | null;
  receivedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: TransferItem[];
  timeline: Array<{ status: string; at: string | null; label: string; detail?: string }>;
}

export interface TransferListItem {
  id: string;
  transferNumber: string;
  sourceBranchId: string;
  sourceBranchCode: string;
  sourceBranchName: string;
  destinationBranchId: string;
  destinationBranchCode: string;
  destinationBranchName: string;
  status: TransferStatus;
  requestedBy: string;
  itemCount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  dispatchedAt: string | null;
  receivedAt: string | null;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  productCount: number;
  purchaseOrderCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierDetail extends Supplier {
  products: Array<{
    id: string;
    productId: string;
    product: { id: string; sku: string; name: string; unitOfMeasure: string };
    supplierProductCode: string | null;
    purchasePrice: number;
    minOrderQuantity: number;
    leadTimeDays: number;
    isPreferred: boolean;
    lastUpdatedAt: string;
    priceHistoryCount: number;
  }>;
}

export interface PurchaseOrderItem {
  id: string;
  product: { id: string; sku: string; name: string; unitOfMeasure: string };
  quantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplier: { id: string; code: string; name: string; contactPerson?: string | null };
  destinationBranch: BranchOption;
  orderDate: string;
  expectedDeliveryDate: string | null;
  status: PurchaseOrderStatus;
  notes: string | null;
  subtotal: number;
  totalAmount: number;
  createdBy: { id: string; fullName: string };
  submittedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: PurchaseOrderItem[];
  receipts: Array<{
    id: string;
    receiptNumber: string;
    receivedAt: string;
    receivedBy: string;
    notes: string | null;
    items: Array<{ purchaseOrderItemId: string; quantity: number; unitCost: number }>;
  }>;
}

export interface PurchaseOrderListItem {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  destinationBranchId: string;
  branchCode: string;
  branchName: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  status: PurchaseOrderStatus;
  subtotal: number;
  totalAmount: number;
  itemCount: number;
  createdBy: string;
  createdAt: string;
}

export interface DashboardData {
  kpis: {
    totalProducts: number;
    totalStockQuantity: number;
    totalInventoryValue: number;
    lowStockProducts: number;
    outOfStockProducts: number;
    activeBranches: number;
    pendingPurchaseOrders: number;
  };
  inventoryValueByBranch: Array<{ branchId: string; code: string; name: string; value: number; quantity: number }>;
  stockMovementTrends: Array<{ date: string; inbound: number; outbound: number }>;
  topFastMoving: Array<{
    productId: string;
    sku: string;
    name: string;
    units: number;
    last7: number;
    prev7: number;
    avgDailyOutbound: number;
    trendPercent: number | null;
    stock: number;
  }>;
  topSlowMoving: Array<{ productId: string; sku: string; name: string; outboundUnits: number; stock: number; value: number }>;
  lowStockDistribution: Array<{ code: string; name: string; count: number }>;
  recentTransactions: Array<{
    transactionNumber: string;
    movementDate: string;
    type: MovementType;
    quantity: number;
    productSku: string;
    productName: string;
    branchCode: string;
    branchName: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    description: string | null;
    createdAt: string;
    user: string;
  }>;
  analysisWindowDays: number;
}

export interface MovementAnalysisItem {
  productId: string;
  sku: string;
  name: string;
  category: string;
  totalOutbound: number;
  avgDailyOutbound: number;
  lastOutboundAt: string | null;
  daysSinceLastOutbound: number | null;
  trendPercent: number | null;
  stock: number;
  stockValue: number;
  classification: 'FAST_MOVING' | 'NORMAL' | 'SLOW_MOVING' | 'NON_MOVING';
  hasHistory: boolean;
}

export interface MovementAnalysisData {
  periodDays: number;
  rules: string;
  thresholds: { fastMovingMinDaily: number; slowMovingMaxDaily: number };
  fastMoving: MovementAnalysisItem[];
  slowMoving: MovementAnalysisItem[];
  nonMoving: MovementAnalysisItem[];
  summary: {
    totalProducts: number;
    fastMovingCount: number;
    slowMovingCount: number;
    nonMovingCount: number;
    valueTiedInNonMoving: number;
  };
}

export interface ReorderRecommendation {
  branchId: string;
  branchCode: string;
  branchName: string;
  productId: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  currentStock: number;
  incomingStock: number;
  status: StockStatus;
  avgDailyOutbound: number;
  outboundLast30Days: number;
  movementRecords: number;
  leadTimeDays: number;
  safetyStock: number;
  leadTimeDemand: number;
  reorderPoint: number;
  targetStock: number;
  suggestedReorderQuantity: number;
  estimatedShortage: number;
  estimatedPurchaseValue: number;
  preferredSupplier: { id: string; name: string; price: number; minOrderQuantity: number; leadTimeDays: number } | null;
  alternativeSuppliers: Array<{ id: string; name: string; price: number; leadTimeDays: number }>;
  urgency: 'HIGH' | 'MEDIUM' | 'LOW';
  dataBased: boolean;
  basis: string;
  calculation: {
    formula: string;
    values: Record<string, number>;
  };
}

export interface ReorderData {
  generatedAt: string;
  methodology: string;
  totalRecommendations: number;
  items: ReorderRecommendation[];
}

export interface BranchComparisonItem {
  id: string;
  code: string;
  name: string;
  city: string | null;
  productCount: number;
  stockQuantity: number;
  stockValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  inboundLast30Days: number;
  outboundLast30Days: number;
}

export interface ValuationData {
  branches: Array<{ branchId: string; code: string; name: string; quantity: number; value: number; products: number }>;
  totalQuantity: number;
  totalValue: number;
}

export interface ImportPreviewRow {
  rowNumber: number;
  values: Record<string, string>;
  errors: string[];
  valid: boolean;
}

export interface ImportPreview {
  kind: 'products' | 'inventory';
  fileName: string;
  columns: string[];
  totalRows: number;
  validRows: number;
  failedRows: number;
  skippedRows: number;
  rows: ImportPreviewRow[];
  errorReportCsv: string;
}

export interface ImportSummary {
  kind: 'products' | 'inventory';
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  skippedRows: number;
  errors: Array<{ row: number; message: string }>;
  errorReportCsv: string;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  previousValues: unknown;
  newValues: unknown;
  description: string | null;
  user: { fullName: string; email: string } | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface AnalyticsRules {
  fastMovingMinDaily: number;
  slowMovingMaxDaily: number;
  defaultLeadTimeDays: number;
  analysisWindowDays: number;
  description: string;
}
