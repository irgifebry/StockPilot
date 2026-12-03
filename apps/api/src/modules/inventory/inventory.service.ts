import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  StockStatus,
  type MovementType,
  type StockBalance,
  type StockMovement,
} from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { assertBranchAccess, resolveBranchScope } from '@/common/guards/roles.guard';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { DomainException } from '@/common/domain.exception';
import { generateDocumentNumber, parseOptionalDate, round, toNumber } from '@/common/utils';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { HistoryQueryDto, InventoryQueryDto, StockAdjustmentDto, StockOpnameDto, ValuationQueryDto } from './dto/inventory.dto';

export interface RecordMovementInput {
  productId: string;
  branchId: string;
  type: MovementType;
  /** Signed quantity: positive = inbound, negative = outbound. */
  quantity: number;
  unitCost?: number | null;
  referenceNumber?: string;
  notes?: string;
  userId: string;
  movementDate?: Date;
  allowNegative?: boolean;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Locks the balance row so concurrent movements cannot overwrite each other. */
  private async lockBalance(tx: Prisma.TransactionClient, branchId: string, productId: string) {
    await tx.$queryRaw`
      SELECT id FROM "StockBalance"
      WHERE "branchId" = ${branchId} AND "productId" = ${productId}
      FOR UPDATE
    `;
    let balance = await tx.stockBalance.findUnique({
      where: { branchId_productId: { branchId, productId } },
    });
    if (!balance) {
      try {
        balance = await tx.stockBalance.create({ data: { branchId, productId } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          balance = await tx.stockBalance.findUnique({
            where: { branchId_productId: { branchId, productId } },
          });
        } else throw error;
      }
    }
    if (!balance) throw new DomainException('Gagal mengunci saldo stok', 'BALANCE_LOCK_FAILED');
    return balance;
  }

  /** The single write path for every stock change. Always call inside a Prisma transaction. */
  async recordMovement(tx: Prisma.TransactionClient, input: RecordMovementInput): Promise<StockMovement> {
    if (!Number.isFinite(input.quantity) || input.quantity === 0) {
      throw new DomainException('Kuantitas pergerakan harus bukan nol', 'INVALID_QUANTITY');
    }
    const product = await tx.product.findUnique({
      where: { id: input.productId },
      select: { id: true, minStock: true, status: true },
    });
    if (!product) throw new NotFoundException('Produk tidak ditemukan');
    if (product.status === 'ARCHIVED' && input.quantity > 0) {
      throw new DomainException('Produk yang diarsipkan tidak dapat menerima stok masuk', 'PRODUCT_ARCHIVED');
    }

    const balance = await this.lockBalance(tx, input.branchId, input.productId);
    const previous = toNumber(balance.quantity);
    const resulting = round(previous + input.quantity);
    if (resulting < 0 && !input.allowNegative) {
      throw new DomainException(
        `Stok tidak mencukupi. Tersedia ${previous}, diminta ${Math.abs(input.quantity)}`,
        'INSUFFICIENT_STOCK',
        422,
        { previousStock: previous, attempted: input.quantity, resultingStock: resulting },
      );
    }

    let averageCost = toNumber(balance.averageCost);
    if (input.quantity > 0 && input.unitCost !== undefined && input.unitCost !== null) {
      const totalBefore = previous * averageCost;
      averageCost = (totalBefore + input.quantity * input.unitCost) / (previous + input.quantity);
    }
    const status = this.computeStatus(resulting, toNumber(product.minStock));
    const movementDate = input.movementDate ?? new Date();

    const movement = await tx.stockMovement.create({
      data: {
        transactionNumber: generateDocumentNumber('SM', movementDate),
        productId: input.productId,
        branchId: input.branchId,
        movementType: input.type,
        quantity: input.quantity,
        previousStock: previous,
        resultingStock: resulting,
        unitCost: input.unitCost ?? null,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
        movementDate,
        createdById: input.userId,
      },
    });

    await tx.stockBalance.update({
      where: { id: balance.id },
      data: {
        quantity: resulting,
        averageCost: round(averageCost),
        stockStatus: status,
        lastMovementAt: movementDate,
      },
    });
    return movement;
  }

  computeStatus(quantity: number, minStock: number): StockStatus {
    if (quantity <= 0) return StockStatus.OUT_OF_STOCK;
    if (minStock > 0 && quantity <= minStock) return StockStatus.LOW_STOCK;
    return StockStatus.IN_STOCK;
  }

  async adjustStock(dto: StockAdjustmentDto, user: AuthenticatedUser) {
    assertBranchAccess(user, dto.branchId);
    if (user.role !== 'SUPER_ADMIN' && dto.allowNegative) {
      throw new ForbiddenException('Hanya Super Admin yang dapat mengizinkan stok negatif');
    }
    const product = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!product) throw new NotFoundException('Produk tidak ditemukan');

    const movement = await this.prisma.withTransaction(async (tx) => {
      const balance = await this.lockBalance(tx, dto.branchId, dto.productId);
      const current = toNumber(balance.quantity);
      const delta = dto.mode === 'SET' ? round(dto.quantity - current) : round(dto.quantity);
      if (delta === 0) throw new DomainException('Tidak ada perubahan stok', 'NO_CHANGE');
      return this.recordMovement(tx, {
        productId: dto.productId,
        branchId: dto.branchId,
        type: 'STOCK_ADJUSTMENT',
        quantity: delta,
        unitCost: dto.unitCost ?? toNumber(product.averageCost),
        referenceNumber: dto.referenceNumber,
        notes: dto.notes,
        userId: user.id,
        movementDate: parseOptionalDate(dto.movementDate),
        allowNegative: dto.allowNegative,
      });
    });

    await this.audit.log({
      action: 'ADJUST',
      entityType: 'StockBalance',
      entityId: movement.id,
      newValues: {
        productId: dto.productId,
        branchId: dto.branchId,
        delta: toNumber(movement.quantity),
        resultingStock: toNumber(movement.resultingStock),
      },
    });
    return this.toMovementDto(movement);
  }

  async stockOpname(dto: StockOpnameDto, user: AuthenticatedUser) {
    assertBranchAccess(user, dto.branchId);
    if (!dto.items.length) throw new DomainException('Daftar item opname kosong', 'EMPTY_OPNAME');
    const uniqueIds = [...new Set(dto.items.map((item) => item.productId))];
    const count = await this.prisma.product.count({ where: { id: { in: uniqueIds } } });
    if (count !== uniqueIds.length) throw new NotFoundException('Sebagian produk tidak ditemukan');

    const movements = await this.prisma.withTransaction(async (tx) => {
      const results: StockMovement[] = [];
      for (const item of dto.items) {
        const balance = await this.lockBalance(tx, dto.branchId, item.productId);
        const delta = round(item.quantity - toNumber(balance.quantity));
        if (delta === 0) continue;
        results.push(
          await this.recordMovement(tx, {
            productId: item.productId,
            branchId: dto.branchId,
            type: 'STOCK_ADJUSTMENT',
            quantity: delta,
            referenceNumber: 'OPNAME',
            notes: `Stock opname: ${dto.notes ?? 'penyesuaian fisik'}`,
            userId: user.id,
          }),
        );
      }
      return results;
    });

    await this.audit.log({
      action: 'ADJUST',
      entityType: 'StockOpname',
      entityId: dto.branchId,
      newValues: { count: movements.length, items: dto.items },
    });
    return { adjusted: movements.length, movements: movements.map((m) => this.toMovementDto(m)) };
  }

  async findAll(query: InventoryQueryDto, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    if (query.branchId) assertBranchAccess(user, query.branchId);
    const branchFilter = query.branchId
      ? { in: [query.branchId] }
      : scope === null
        ? undefined
        : { in: scope };
    const where: Prisma.StockBalanceWhereInput = {
      ...(branchFilter ? { branchId: branchFilter } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.status ? { stockStatus: query.status } : {}),
      ...(query.brand ? { product: { brand: { equals: query.brand, mode: 'insensitive' as const } } } : {}),
      ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
      ...(query.search
        ? {
            product: {
              OR: [
                { sku: { contains: query.search, mode: 'insensitive' as const } },
                { name: { contains: query.search, mode: 'insensitive' as const } },
              ],
            },
          }
        : {}),
    };
    const sortBy = query.sortBy && ['quantity', 'averageCost', 'lastMovementAt', 'createdAt'].includes(query.sortBy)
      ? query.sortBy
      : 'quantity';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockBalance.findMany({
        where,
        orderBy: { product: { sku: query.sortOrder === 'desc' ? 'desc' : 'asc' } },
        ...skipTake(query.page, query.pageSize),
        include: {
          branch: { select: { code: true, name: true } },
          product: { select: { sku: true, name: true, brand: true, unitOfMeasure: true, minStock: true, targetStock: true, category: { select: { id: true, code: true, name: true } } } },
        },
      }),
      this.prisma.stockBalance.count({ where }),
    ]);
    void sortBy;
    const incoming = await this.getIncomingMap(
      rows.map((row) => row.branchId),
      rows.map((row) => row.productId),
    );
    return {
      items: rows.map((row) => {
        const quantity = toNumber(row.quantity);
        const reserved = toNumber(row.reservedQuantity);
        const avgCost = toNumber(row.averageCost);
        return {
          id: row.id,
          branchId: row.branchId,
          branchCode: row.branch.code,
          branchName: row.branch.name,
          productId: row.productId,
          sku: row.product.sku,
          productName: row.product.name,
          brand: row.product.brand,
          category: row.product.category,
          unitOfMeasure: row.product.unitOfMeasure,
          quantity,
          available: round(quantity - reserved),
          reserved,
          incoming: incoming.get(`${row.branchId}:${row.productId}`) ?? 0,
          averageCost: avgCost,
          value: round(quantity * avgCost, 2),
          minStock: toNumber(row.product.minStock),
          targetStock: toNumber(row.product.targetStock),
          status: row.stockStatus,
          lastMovementAt: row.lastMovementAt,
        };
      }),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findByProduct(productId: string, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const balances = await this.prisma.stockBalance.findMany({
      where: {
        productId,
        ...(scope !== null ? { branchId: { in: scope } } : {}),
      },
      include: { branch: { select: { id: true, code: true, name: true } }, product: { select: { sku: true, name: true, unitOfMeasure: true, minStock: true } } },
      orderBy: { branch: { code: 'asc' } },
    });
    return balances.map((balance) => {
      const quantity = toNumber(balance.quantity);
      return {
        branch: balance.branch,
        product: balance.product,
        quantity,
        available: round(quantity - toNumber(balance.reservedQuantity)),
        averageCost: toNumber(balance.averageCost),
        value: round(quantity * toNumber(balance.averageCost), 2),
        status: balance.stockStatus,
        lastMovementAt: balance.lastMovementAt,
      };
    });
  }

  async findOne(branchId: string, productId: string, user: AuthenticatedUser) {
    assertBranchAccess(user, branchId);
    const balance = await this.prisma.stockBalance.findUnique({
      where: { branchId_productId: { branchId, productId } },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        product: { select: { id: true, sku: true, name: true, unitOfMeasure: true, minStock: true, targetStock: true, brand: true } },
      },
    });
    if (!balance) return null;
    const quantity = toNumber(balance.quantity);
    return {
      branch: balance.branch,
      product: balance.product,
      quantity,
      available: round(quantity - toNumber(balance.reservedQuantity)),
      averageCost: toNumber(balance.averageCost),
      value: round(quantity * toNumber(balance.averageCost), 2),
      status: balance.stockStatus,
      lastMovementAt: balance.lastMovementAt,
    };
  }

  async valuation(query: ValuationQueryDto, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const where: Prisma.StockBalanceWhereInput = query.branchId
      ? { branchId: query.branchId }
      : scope !== null
        ? { branchId: { in: scope } }
        : {};
    if (query.branchId) assertBranchAccess(user, query.branchId);
    const balances = await this.prisma.stockBalance.findMany({
      where,
      include: { branch: { select: { id: true, code: true, name: true } }, product: { select: { categoryId: true } } },
    });
    const byBranch = new Map<string, { branchId: string; code: string; name: string; quantity: number; value: number; products: number }>();
    for (const row of balances) {
      const key = row.branchId;
      const entry = byBranch.get(key) ?? { branchId: key, code: row.branch.code, name: row.branch.name, quantity: 0, value: 0, products: 0 };
      entry.quantity = round(entry.quantity + toNumber(row.quantity));
      entry.value = round(entry.value + toNumber(row.quantity) * toNumber(row.averageCost), 2);
      entry.products += 1;
      byBranch.set(key, entry);
    }
    const branches = [...byBranch.values()].sort((a, b) => b.value - a.value);
    return {
      branches,
      totalQuantity: round(branches.reduce((sum, b) => sum + b.quantity, 0)),
      totalValue: round(branches.reduce((sum, b) => sum + b.value, 0), 2),
    };
  }

  async exportRows(query: InventoryQueryDto, user: AuthenticatedUser) {
    const result = await this.findAll({ ...query, page: 1, pageSize: 200, sortBy: undefined }, user);
    return result.items;
  }

  async getIncomingMap(branchIds: string[], productIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!branchIds.length || !productIds.length) return map;
    const uniqueBranches = [...new Set(branchIds)];
    const uniqueProducts = [...new Set(productIds)];
    const [poItems, transferItems] = await this.prisma.$transaction([
      this.prisma.purchaseOrderItem.findMany({
        where: {
          productId: { in: uniqueProducts },
          purchaseOrder: {
            destinationBranchId: { in: uniqueBranches },
            status: { in: ['ORDERED', 'PARTIALLY_RECEIVED'] },
          },
        },
        select: {
          productId: true,
          quantity: true,
          receivedQuantity: true,
          purchaseOrder: { select: { destinationBranchId: true } },
        },
      }),
      this.prisma.stockTransferItem.findMany({
        where: {
          productId: { in: uniqueProducts },
          transfer: {
            destinationBranchId: { in: uniqueBranches },
            status: { in: ['IN_TRANSIT', 'PARTIALLY_RECEIVED'] },
          },
        },
        select: {
          productId: true,
          dispatchedQuantity: true,
          receivedQuantity: true,
          transfer: { select: { destinationBranchId: true } },
        },
      }),
    ]);
    for (const item of poItems) {
      const key = `${item.purchaseOrder.destinationBranchId}:${item.productId}`;
      map.set(key, round((map.get(key) ?? 0) + Math.max(0, toNumber(item.quantity) - toNumber(item.receivedQuantity))));
    }
    for (const item of transferItems) {
      const key = `${item.transfer.destinationBranchId}:${item.productId}`;
      map.set(key, round((map.get(key) ?? 0) + Math.max(0, toNumber(item.dispatchedQuantity) - toNumber(item.receivedQuantity))));
    }
    return map;
  }

  private toMovementDto(movement: StockMovement) {
    return {
      id: movement.id,
      transactionNumber: movement.transactionNumber,
      productId: movement.productId,
      branchId: movement.branchId,
      movementType: movement.movementType,
      quantity: toNumber(movement.quantity),
      previousStock: toNumber(movement.previousStock),
      resultingStock: toNumber(movement.resultingStock),
      unitCost: toNumber(movement.unitCost),
      referenceNumber: movement.referenceNumber,
      notes: movement.notes,
      movementDate: movement.movementDate,
      createdById: movement.createdById,
    };
  }
}
