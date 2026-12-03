import { Algorithm, hash as argonHash } from '@node-rs/argon2';
import {
  AuditAction,
  BranchStatus,
  MovementType,
  PrismaClient,
  PurchaseOrderStatus,
  RoleName,
  StockStatus,
  SupplierStatus,
  TransferStatus,
  type MovementType as MovementTypeType,
  type Product,
} from '@prisma/client';

const prisma = new PrismaClient();
const SEED = 20261203;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)]!;
const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const toNumber = (value: unknown): number => Number(value ?? 0);
const daysAgo = (days: number, hour = 9) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, int(0, 59), int(0, 59), 0);
  return date;
};

const BRANCHES = [
  { code: 'JKT-01', name: 'Cabang Jakarta Pusat', city: 'Jakarta' },
  { code: 'SBY-01', name: 'Cabang Surabaya', city: 'Surabaya' },
  { code: 'BDG-01', name: 'Cabang Bandung', city: 'Bandung' },
  { code: 'MDN-01', name: 'Cabang Medan', city: 'Medan' },
  { code: 'MKS-01', name: 'Cabang Makassar', city: 'Makassar' },
];

const CATEGORIES = [
  { code: 'BVR', name: 'Minuman', items: ['Kopi Arabika', 'Kopi Robusta', 'Teh Hitam', 'Teh Hijau', 'Air Mineral'] },
  { code: 'FNB', name: 'Makanan Ringan', items: ['Keripik Singkong', 'Kacang Goreng', 'Biskuit Butter', 'Cokelat Batang', 'Permen Mint'] },
  { code: 'SMR', name: 'Sembako', items: ['Beras Premium', 'Minyak Goreng', 'Gula Pasir', 'Tepung Terigu', 'Garam Halus'] },
  { code: 'HOM', name: 'Perawatan Rumah', items: ['Deterjen Cuci', 'Pembersih Lantai', 'Spons Dapur', 'Tissue Roll', 'Trash Bag'] },
  { code: 'ELC', name: 'Elektronik', items: ['Kabel USB', 'Adapt Charger', 'Lampu LED', 'Baterai AA', 'Stop Kontak'] },
  { code: 'OFF', name: 'Alat Tulis', items: ['Buku Catatan', 'Pulpen Hitam', 'Kertas A4', 'Map Plastik', 'Penggaris'] },
  { code: 'HLT', name: 'Kesehatan', items: ['Vitamin C', 'Masker Medis', 'Hand Sanitizer', 'Termometer', 'Obat Nyamuk'] },
  { code: 'BAB', name: 'Perlengkapan Bayi', items: ['Popok Bayi', 'Susu Formula', 'Tisu Bayi', 'Botol Susu', 'Minyak Bayi'] },
  { code: 'PET', name: 'Makanan Hewan', items: ['Makanan Kucing', 'Makanan Anjing', 'Pasir Kucing', 'Kaleng Ikan', 'Biskuit Anjing'] },
  { code: 'CLN', name: 'Kecantikan', items: ['Sabun Mandi', 'Shampoo', 'Losion', 'Lip Balm', 'Hand Body'] },
  { code: 'FRZ', name: 'Makanan Beku', items: ['Nugget Ayam', 'Sosis Sapi', 'Es Krim', 'Sayur Beku', 'Ikan Beku'] },
  { code: 'TOB', name: 'Rokok & Tembakau', items: ['Rokok Filter', 'Rokok Mild', 'Tembakau Cup', 'Kertas Rol', 'Korek Api'] },
];

const BRANDS = ['Nusantara', 'Sumber Rejeki', 'Bintang', 'Tiga Saudara', 'Hijau Abadi', 'Maju Jaya', 'Putra Niaga', 'Sinar Baru'];
const VARIANTS = ['100g', '250g', '500g', '1 kg', '1 liter', '2 liter', 'isi 10', 'isi 24'];
const SUPPLIER_NAMES = [
  'CV Mitra Niaga', 'PT Sinar Abadi Distribution', 'CV Berkah Jaya', 'PT Nusantara Trading',
  'CV Sentosa Wholesale', 'PT Maju Bersama', 'CV Rejeki Lancar', 'PT Karya Utama',
  'CV Bahari Niaga', 'PT Agro Nusantara', 'CV Bintang Timur', 'PT Sejahtera Abadi',
];

async function main() {
  console.log('🌱 Seeding StockPilot...');

  await prisma.$transaction([
    prisma.purchaseReceiptItem.deleteMany(),
    prisma.purchaseReceipt.deleteMany(),
    prisma.purchaseOrderItem.deleteMany(),
    prisma.purchaseOrder.deleteMany(),
    prisma.stockTransferItem.deleteMany(),
    prisma.stockTransfer.deleteMany(),
    prisma.stockMovement.deleteMany(),
    prisma.stockBalance.deleteMany(),
    prisma.supplierPriceHistory.deleteMany(),
    prisma.supplierProduct.deleteMany(),
    prisma.supplier.deleteMany(),
    prisma.reorderPolicy.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.userBranch.deleteMany(),
    prisma.user.deleteMany(),
    prisma.product.deleteMany(),
    prisma.category.deleteMany(),
    prisma.branch.deleteMany(),
    prisma.role.deleteMany(),
  ]);

  const roleNames = Object.values(RoleName);
  const roles = await Promise.all(
    roleNames.map((name) =>
      prisma.role.create({
        data: {
          name,
          description: name.replaceAll('_', ' ').toLowerCase(),
          permissions: { all: name === 'SUPER_ADMIN' },
        },
      }),
    ),
  );
  const roleId = (name: RoleName) => roles.find((role) => role.name === name)!.id;

  const branches = await Promise.all(
    BRANCHES.map((branch) =>
      prisma.branch.create({
        data: {
          code: branch.code,
          name: branch.name,
          city: branch.city,
          address: `Jl. Niaga No. ${int(10, 200)}, ${branch.city}`,
          phone: `021-${int(1000000, 9999999)}`,
          email: `${branch.code.toLowerCase().replace('-', '')}@stockpilot.demo`,
          managerName: pick(['Andi Saputra', 'Rina Wijaya', 'Budi Santoso', 'Siti Rahayu', 'Dedi Kurniawan']),
          status: BranchStatus.ACTIVE,
        },
      }),
    ),
  );

  const categories = await Promise.all(
    CATEGORIES.map((category) =>
      prisma.category.create({
        data: { code: category.code, name: category.name, description: `Kategori ${category.name}` },
      }),
    ),
  );

  const passwordHash = await argonHash('Password123!', {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19_456,
    timeCost: 3,
    parallelism: 1,
  });
  const userSpecs: Array<{ email: string; fullName: string; role: RoleName; branches: string[] }> = [
    { email: 'superadmin@stockpilot.demo', fullName: 'Arya Pratama', role: 'SUPER_ADMIN', branches: branches.map((b) => b.id) },
    { email: 'purchasing@stockpilot.demo', fullName: 'Dewi Anggraini', role: 'PURCHASING_MANAGER', branches: branches.slice(0, 3).map((b) => b.id) },
    { email: 'manager.jkt@stockpilot.demo', fullName: 'Rizky Mahendra', role: 'BRANCH_MANAGER', branches: [branches[0]!.id] },
    { email: 'manager.sby@stockpilot.demo', fullName: 'Nadia Putri', role: 'BRANCH_MANAGER', branches: [branches[1]!.id] },
    { email: 'staff.jkt@stockpilot.demo', fullName: 'Fajar Ramadhan', role: 'WAREHOUSE_STAFF', branches: [branches[0]!.id] },
    { email: 'staff.bdg@stockpilot.demo', fullName: 'Fitri Handayani', role: 'WAREHOUSE_STAFF', branches: [branches[2]!.id] },
    { email: 'viewer@stockpilot.demo', fullName: 'Putra Wicaksono', role: 'VIEWER', branches: branches.map((b) => b.id) },
  ];
  const users = await Promise.all(
    userSpecs.map((spec) =>
      prisma.user.create({
        data: {
          email: spec.email,
          fullName: spec.fullName,
          passwordHash,
          phone: `0812-${int(10000000, 99999999)}`,
          roleId: roleId(spec.role),
          lastLoginAt: daysAgo(int(0, 5)),
          branches: { create: spec.branches.map((branchId) => ({ branchId, isPrimary: branchId === spec.branches[0] })) },
        },
      }),
    ),
  );
  const superAdmin = users[0]!;

  const suppliers = await Promise.all(
    SUPPLIER_NAMES.map((name, index) =>
      prisma.supplier.create({
        data: {
          code: `SUP-${String(index + 1).padStart(3, '0')}`,
          name,
          contactPerson: pick(['Taruno', 'Sari', 'Hendra', 'Wati', 'Bambang', 'Lina']),
          phone: `022-${int(1000000, 9999999)}`,
          email: `sales${index + 1}@supplier.demo`,
          address: `Jl. Industri No. ${index + 5}, Bandung`,
          status: SupplierStatus.ACTIVE,
        },
      }),
    ),
  );

  const products: Product[] = [];
  for (let categoryIndex = 0; categoryIndex < categories.length; categoryIndex += 1) {
    const category = categories[categoryIndex]!;
    const catalog = CATEGORIES[categoryIndex]!.items;
    for (let index = 0; index < 10; index += 1) {
      const name = `${pick(BRANDS)} ${catalog[index % catalog.length]} ${pick(VARIANTS)}`;
      const averageCost = int(3, 180) * 1000;
      const minStock = int(10, 60);
      products.push(
        await prisma.product.create({
          data: {
            sku: `PRD-${String(categoryIndex * 10 + index + 1).padStart(4, '0')}`,
            name,
            barcode: `899${String(categoryIndex * 10 + index + 1).padStart(10, '0')}`,
            brand: pick(BRANDS),
            categoryId: category.id,
            unitOfMeasure: pick(['pcs', 'pack', 'kg', 'liter']),
            description: `Produk ${catalog[index % catalog.length]} untuk kebutuhan Operasional cabang.`,
            averageCost,
            sellingPrice: round(averageCost * 1.25, 0),
            minStock,
            targetStock: minStock * int(3, 8),
            status: 'ACTIVE',
          },
        }),
      );
    }
  }

  for (const product of products) {
    const supplierCount = int(2, 3);
    const chosen = [...suppliers].sort(() => rand() - 0.5).slice(0, supplierCount);
    for (let index = 0; index < chosen.length; index += 1) {
      const supplier = chosen[index]!;
      const basePrice = round(Number(product.averageCost) * (0.82 + index * 0.07), 0);
      const supplierProduct = await prisma.supplierProduct.create({
        data: {
          supplierId: supplier.id,
          productId: product.id,
          supplierProductCode: `SP-${product.sku}-${supplier.code}`,
          purchasePrice: basePrice,
          minOrderQuantity: int(5, 50),
          leadTimeDays: int(3, 21),
          isPreferred: index === 0,
          lastUpdatedAt: daysAgo(int(1, 60)),
        },
      });
      await prisma.supplierPriceHistory.createMany({
        data: [
          { supplierProductId: supplierProduct.id, price: round(basePrice * 1.08, 0), effectiveFrom: daysAgo(int(120, 90)) },
          { supplierProductId: supplierProduct.id, price: round(basePrice * 1.03, 0), effectiveFrom: daysAgo(int(60, 30)) },
          { supplierProductId: supplierProduct.id, price: basePrice, effectiveFrom: daysAgo(int(10, 1)) },
        ],
      });
    }
  }

  // --- Inventory ledger simulation -------------------------------------------------------
  interface BalanceState {
    branchId: string;
    productId: string;
    quantity: number;
    costTotal: number;
    lastMovementAt: Date;
  }
  const states = new Map<string, BalanceState>();
  const ledger: Array<{
    transactionNumber: string;
    productId: string;
    branchId: string;
    movementType: MovementTypeType;
    quantity: number;
    previousStock: number;
    resultingStock: number;
    unitCost: number;
    referenceNumber: string | null;
    notes: string;
    movementDate: Date;
    createdById: string;
  }> = [];
  let movementCounter = 0;
  const record = (
    productId: string,
    branchId: string,
    type: MovementTypeType,
    quantity: number,
    unitCost: number,
    days: number,
    reference: string | null,
    notes: string,
  ) => {
    const key = `${branchId}:${productId}`;
    let state = states.get(key);
    if (!state) {
      state = { branchId, productId, quantity: 0, costTotal: 0, lastMovementAt: daysAgo(days) };
      states.set(key, state);
    }
    const previous = state.quantity;
    const resulting = round(previous + quantity, 4);
    if (resulting < 0) return;
    movementCounter += 1;
    const date = daysAgo(days);
    ledger.push({
      transactionNumber: `SM-SEED-${String(movementCounter).padStart(6, '0')}`,
      productId,
      branchId,
      movementType: type,
      quantity,
      previousStock: previous,
      resultingStock: resulting,
      unitCost,
      referenceNumber: reference,
      notes,
      movementDate: date,
      createdById: superAdmin.id,
    });
    state.quantity = resulting;
    if (quantity > 0) state.costTotal = round(previous * (previous ? state.costTotal / previous : unitCost) + quantity * unitCost, 4);
    state.lastMovementAt = date;
  };

  const poNumbers = Array.from({ length: 12 }, (_, i) => `PO-SEED-${String(i + 1).padStart(4, '0')}`);
  const transferNumbers = Array.from({ length: 6 }, (_, i) => `TRF-SEED-${String(i + 1).padStart(4, '0')}`);

  products.forEach((product, productIndex) => {
    const minStock = Number(product.minStock);
    const cost = Number(product.averageCost);
    const scenario =
      productIndex < 12
        ? 'fast'
        : productIndex >= 90 && productIndex < 108
          ? 'slow'
          : productIndex >= 114
            ? 'none'
            : 'normal';
    branches.forEach((branch) => {
      let initial = int(minStock * 2, minStock * 8);
      if (productIndex >= 108 && branch.id === branches[4]!.id) initial = 0;
      if (productIndex >= 100 && productIndex < 105) initial = minStock + int(0, 4);
      if (initial > 0) {
        record(product.id, branch.id, MovementType.OPENING_STOCK, initial, cost, 120, null, 'Stok awal seed');
      } else {
        const key = `${branch.id}:${product.id}`;
        states.set(key, { branchId: branch.id, productId: product.id, quantity: 0, costTotal: 0, lastMovementAt: daysAgo(120) });
      }
    });

    const daysRange = scenario === 'fast' ? 30 : 90;
    for (let day = daysRange; day >= 0; day -= 1) {
      const targetBranch = scenario === 'fast' ? branches[productIndex % branches.length]! : pick(branches);
      if (scenario === 'none') continue;
      if (scenario === 'fast') {
        record(product.id, targetBranch.id, MovementType.SALES_OUT, -int(20, 50), cost, day, null, 'Penjualan harian (fast moving)');
        if (day % 4 === 0) {
          record(product.id, targetBranch.id, MovementType.PURCHASE_RECEIVED, int(150, 350), cost, day, pick(poNumbers), 'Penerimaan pembelian');
        }
      } else if (scenario === 'slow') {
        if (day === 65 || day === 20) {
          record(product.id, targetBranch.id, MovementType.SALES_OUT, -int(1, 3), cost, day, null, 'Penjualan sporadis (slow moving)');
        }
      } else {
        if (rand() < 0.22) {
          record(product.id, targetBranch.id, MovementType.SALES_OUT, -int(2, 14), cost, day, null, 'Penjualan');
        }
        if (rand() < 0.08) {
          record(product.id, targetBranch.id, MovementType.PURCHASE_RECEIVED, int(40, 160), cost, day, pick(poNumbers), 'Penerimaan pembelian');
        }
      }
    }
  });

  // Transfer events included in the ledger.
  transferNumbers.forEach((transferNumber, index) => {
    const source = branches[index % branches.length]!;
    const destination = branches[(index + 1) % branches.length]!;
    const product = products[index * 3]!;
    const quantity = int(10, 40);
    record(product.id, source.id, MovementType.TRANSFER_OUT, -quantity, Number(product.averageCost), 5 - index, transferNumber, 'Transfer antar cabang');
    record(product.id, destination.id, MovementType.TRANSFER_IN, quantity, Number(product.averageCost), 4 - index, transferNumber, 'Transfer antar cabang');
  });

  await prisma.stockMovement.createMany({ data: ledger });
  await prisma.stockBalance.createMany({
    data: [...states.values()].map((state) => {
      const product = products.find((item) => item.id === state.productId)!;
      const minStock = Number(product.minStock);
      const status =
        state.quantity <= 0 ? StockStatus.OUT_OF_STOCK : state.quantity <= minStock ? StockStatus.LOW_STOCK : StockStatus.IN_STOCK;
      return {
        branchId: state.branchId,
        productId: state.productId,
        quantity: state.quantity,
        averageCost: round(state.quantity > 0 ? state.costTotal / state.quantity : Number(product.averageCost), 4),
        stockStatus: status,
        lastMovementAt: state.lastMovementAt,
      };
    }),
  });

  // --- Purchase orders -------------------------------------------------------------------
  for (let index = 0; index < poNumbers.length; index += 1) {
    const status: PurchaseOrderStatus =
      index % 4 === 0 ? 'DRAFT' : index % 4 === 1 ? 'ORDERED' : index % 4 === 2 ? 'PARTIALLY_RECEIVED' : 'RECEIVED';
    const supplier = suppliers[index % suppliers.length]!;
    const branch = branches[index % branches.length]!;
    const orderItems = Array.from({ length: int(3, 6) }, (_, itemIndex) => {
      const product = products[(index * 5 + itemIndex) % products.length]!;
      const quantity = int(20, 150);
      const unitPrice = Number(product.averageCost);
      return { product, quantity, unitPrice, lineTotal: round(quantity * unitPrice, 2) };
    });
    const subtotal = round(orderItems.reduce((sum, item) => sum + item.lineTotal, 0), 2);
    const receivedRatio = status === 'RECEIVED' ? 1 : status === 'PARTIALLY_RECEIVED' ? 0.5 : 0;
    const po = await prisma.purchaseOrder.create({
      data: {
        poNumber: poNumbers[index]!,
        supplierId: supplier.id,
        destinationBranchId: branch.id,
        orderDate: daysAgo(int(20, 55)),
        expectedDeliveryDate: daysAgo(int(1, 15)),
        status,
        notes: 'Purchase order contoh hasil seeding',
        subtotal,
        totalAmount: subtotal,
        createdById: users[1]!.id,
        submittedAt: status === 'DRAFT' ? null : daysAgo(int(18, 40)),
        completedAt: status === 'RECEIVED' ? daysAgo(int(1, 10)) : null,
        items: {
          create: orderItems.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            receivedQuantity: round(item.quantity * receivedRatio, 2),
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
          })),
        },
      },
    });
    if (receivedRatio > 0) {
      await prisma.purchaseReceipt.create({
        data: {
          receiptNumber: `REC-SEED-${String(index + 1).padStart(4, '0')}`,
          purchaseOrderId: po.id,
          receivedById: users[4]!.id,
          receivedAt: daysAgo(int(1, 10)),
          notes: 'Penerimaan sebagian',
        },
      });
    }
  }

  // Create receipt items after PO item ids are known.
  const receipts = await prisma.purchaseReceipt.findMany({ include: { purchaseOrder: { include: { items: true } } } });
  for (const receipt of receipts) {
    await prisma.purchaseReceiptItem.createMany({
      data: receipt.purchaseOrder.items.map((item) => ({
        receiptId: receipt.id,
        purchaseOrderItemId: item.id,
        quantity: toNumber(item.receivedQuantity),
        unitCost: toNumber(item.unitPrice),
      })),
    });
  }

  // --- Transfers -------------------------------------------------------------------------
  for (let index = 0; index < transferNumbers.length; index += 1) {
    const source = branches[index % branches.length]!;
    const destination = branches[(index + 1) % branches.length]!;
    const product = products[index * 3]!;
    const status: TransferStatus =
      index === 0 ? 'DRAFT' : index === 1 ? 'PENDING_APPROVAL' : index === 2 ? 'IN_TRANSIT' : index === 3 ? 'PARTIALLY_RECEIVED' : index === 4 ? 'COMPLETED' : 'CANCELLED';
    const requestedQuantity = 30;
    const dispatched = ['DRAFT', 'PENDING_APPROVAL', 'CANCELLED'].includes(status) ? 0 : requestedQuantity;
    const received = status === 'COMPLETED' ? requestedQuantity : status === 'PARTIALLY_RECEIVED' ? 15 : 0;
    await prisma.stockTransfer.create({
      data: {
        transferNumber: transferNumbers[index]!,
        sourceBranchId: source.id,
        destinationBranchId: destination.id,
        status,
        notes: 'Transfer contoh hasil seeding',
        requestedById: users[2]!.id,
        approvedById: status === 'DRAFT' ? null : users[0]!.id,
        approvedAt: status === 'DRAFT' ? null : daysAgo(5),
        dispatchedAt: dispatched > 0 ? daysAgo(5) : null,
        receivedAt: status === 'COMPLETED' ? daysAgo(3) : null,
        cancelledAt: status === 'CANCELLED' ? daysAgo(2) : null,
        items: {
          create: {
            productId: product.id,
            requestedQuantity,
            dispatchedQuantity: dispatched,
            receivedQuantity: received,
            unitCost: Number(product.averageCost),
          },
        },
      },
    });
  }

  // --- Reorder policies -------------------------------------------------------------------
  for (let index = 0; index < 20; index += 1) {
    await prisma.reorderPolicy.create({
      data: {
        productId: products[index]!.id,
        branchId: branches[index % branches.length]!.id,
        safetyStock: int(10, 40),
        targetStock: Number(products[index]!.targetStock),
        leadTimeDays: int(5, 14),
        updatedById: users[1]!.id,
      },
    });
  }

  // --- Audit activity --------------------------------------------------------------------
  await prisma.auditLog.createMany({
    data: [
      { action: AuditAction.LOGIN, entityType: 'User', entityId: superAdmin.id, userId: superAdmin.id, description: 'Login berhasil', ipAddress: '127.0.0.1', createdAt: daysAgo(0) },
      { action: AuditAction.CREATE, entityType: 'Product', entityId: products[0]!.id, userId: users[1]!.id, description: 'Produk dibuat', newValues: { sku: products[0]!.sku }, createdAt: daysAgo(2) },
      { action: AuditAction.ADJUST, entityType: 'StockBalance', userId: users[3]!.id, description: 'Penyesuaian stok', newValues: { delta: 12 }, createdAt: daysAgo(1) },
      { action: AuditAction.RECEIVE, entityType: 'PurchaseOrder', userId: users[4]!.id, description: 'Penerimaan barang', createdAt: daysAgo(1) },
      { action: AuditAction.DISPATCH, entityType: 'StockTransfer', userId: users[3]!.id, description: 'Transfer dikirim', createdAt: daysAgo(3) },
    ],
  });

  console.log(
    `✅ Seed selesai: ${branches.length} cabang, ${products.length} produk, ${categories.length} kategori, ` +
      `${suppliers.length} supplier, ${users.length} pengguna, ${ledger.length} pergerakan stok, ${states.size} saldo stok.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
