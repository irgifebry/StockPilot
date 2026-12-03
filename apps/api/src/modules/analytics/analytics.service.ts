import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { InventoryService } from '@/modules/inventory/inventory.service';
import { resolveBranchScope } from '@/common/guards/roles.guard';
import { endOfDay, parseOptionalDate, round, startOfDay, toNumber } from '@/common/utils';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import { AnalyticsConfig } from './analytics.config';
import type { AnalyticsQueryDto, MovementAnalysisQueryDto, ReorderQueryDto } from './dto/analytics.dto';

interface MovementRow {
  productId: string;
  branchId: string;
  movementType: string;
  quantity: Prisma.Decimal;
  movementDate: Date;
  transactionNumber: string;
  product: { sku: string; name: string };
  branch: { code: string; name: string };
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly config: AnalyticsConfig,
  ) {}

  private branchIds(query: AnalyticsQueryDto, user: AuthenticatedUser): string[] | null {
    const scope = resolveBranchScope(user);
    if (query.branchId) {
      if (scope !== null && !scope.includes(query.branchId)) throw new ForbiddenException('Anda tidak memiliki akses ke cabang ini');
      return [query.branchId];
    }
    return scope;
  }

  private movementWhere(
    query: AnalyticsQueryDto,
    user: AuthenticatedUser,
    days: number,
  ): Prisma.StockMovementWhereInput {
    const branchIds = this.branchIds(query, user);
    const rangeFrom = parseOptionalDate(query.from) ?? new Date(Date.now() - days * 86_400_000);
    const rangeTo = parseOptionalDate(query.to) ?? new Date();
    return {
      ...(branchIds !== null ? { branchId: { in: branchIds } } : {}),
      ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
      movementDate: { gte: startOfDay(rangeFrom), lte: endOfDay(rangeTo) },
    };
  }

  private async loadMovements(where: Prisma.StockMovementWhereInput): Promise<MovementRow[]> {
    return this.prisma.stockMovement.findMany({
      where,
      orderBy: { movementDate: 'desc' },
      take: 50_000,
      select: {
        productId: true,
        branchId: true,
        movementType: true,
        quantity: true,
        movementDate: true,
        transactionNumber: true,
        product: { select: { sku: true, name: true } },
        branch: { select: { code: true, name: true } },
      },
    });
  }

  async dashboard(query: AnalyticsQueryDto, user: AuthenticatedUser) {
    const branchIds = this.branchIds(query, user);
    const rules = this.config.rules();
    const categoryFilter = query.categoryId ? { product: { categoryId: query.categoryId } } : {};
    const balanceFilter: Prisma.StockBalanceWhereInput = {
      ...(branchIds !== null ? { branchId: { in: branchIds } } : {}),
      ...categoryFilter,
    };

    const [balances, activeProducts, activeBranches, pendingOrders, auditLogs] = await this.prisma.$transaction([
      this.prisma.stockBalance.findMany({
        where: balanceFilter,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          product: { select: { sku: true, name: true, categoryId: true } },
        },
      }),
      this.prisma.product.count({
        where: { status: 'ACTIVE', ...(query.categoryId ? { categoryId: query.categoryId } : {}) },
      }),
      this.prisma.branch.count({
        where: { status: 'ACTIVE', ...(branchIds !== null ? { id: { in: branchIds } } : {}) },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          status: { in: ['ORDERED', 'PARTIALLY_RECEIVED'] },
          ...(branchIds !== null ? { destinationBranchId: { in: branchIds } } : {}),
        },
      }),
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { user: { select: { fullName: true } } },
      }),
    ]);

    const totalQuantity = round(balances.reduce((sum, row) => sum + toNumber(row.quantity), 0));
    const totalValue = round(
      balances.reduce((sum, row) => sum + toNumber(row.quantity) * toNumber(row.averageCost), 0),
      2,
    );
    const lowStockCount = balances.filter((row) => row.stockStatus === 'LOW_STOCK').length;
    const outOfStockCount = balances.filter((row) => row.stockStatus === 'OUT_OF_STOCK').length;

    const byBranchMap = new Map<string, { branchId: string; code: string; name: string; value: number; quantity: number }>();
    const lowByBranchMap = new Map<string, { code: string; name: string; count: number }>();
    for (const row of balances) {
      const entry = byBranchMap.get(row.branchId) ?? {
        branchId: row.branchId,
        code: row.branch.code,
        name: row.branch.name,
        value: 0,
        quantity: 0,
      };
      entry.quantity = round(entry.quantity + toNumber(row.quantity));
      entry.value = round(entry.value + toNumber(row.quantity) * toNumber(row.averageCost), 2);
      byBranchMap.set(row.branchId, entry);
      if (row.stockStatus === 'LOW_STOCK') {
        const low = lowByBranchMap.get(row.branchId) ?? { code: row.branch.code, name: row.branch.name, count: 0 };
        low.count += 1;
        lowByBranchMap.set(row.branchId, low);
      }
    }

    const movements = await this.loadMovements(this.movementWhere(query, user, rules.analysisWindowDays));
    const trendMap = new Map<string, { date: string; inbound: number; outbound: number }>();
    const outboundByProduct = new Map<string, { productId: string; sku: string; name: string; units: number; last7: number; prev7: number }>();
    const now = Date.now();
    for (const movement of movements) {
      const date = movement.movementDate.toISOString().slice(0, 10);
      const trend = trendMap.get(date) ?? { date, inbound: 0, outbound: 0 };
      const qty = toNumber(movement.quantity);
      if (qty >= 0) trend.inbound = round(trend.inbound + qty);
      else trend.outbound = round(trend.outbound + Math.abs(qty));
      trendMap.set(date, trend);

      if (qty < 0) {
        const entry = outboundByProduct.get(movement.productId) ?? {
          productId: movement.productId,
          sku: movement.product.sku,
          name: movement.product.name,
          units: 0,
          last7: 0,
          prev7: 0,
        };
        entry.units = round(entry.units + Math.abs(qty));
        const ageDays = (now - movement.movementDate.getTime()) / 86_400_000;
        if (ageDays <= 7) entry.last7 += Math.abs(qty);
        else if (ageDays <= 14) entry.prev7 += Math.abs(qty);
        outboundByProduct.set(movement.productId, entry);
      }
    }

    const stockByProduct = new Map<string, { quantity: number; value: number }>();
    for (const row of balances) {
      const entry = stockByProduct.get(row.productId) ?? { quantity: 0, value: 0 };
      entry.quantity = round(entry.quantity + toNumber(row.quantity));
      entry.value = round(entry.value + toNumber(row.quantity) * toNumber(row.averageCost), 2);
      stockByProduct.set(row.productId, entry);
    }

    const sortedFast = [...outboundByProduct.values()].sort((a, b) => b.units - a.units);
    const slowCandidates = [...stockByProduct.entries()]
      .filter(([productId]) => {
        const outbound = outboundByProduct.get(productId);
        return !outbound || outbound.units <= rules.slowMovingMaxDaily * rules.analysisWindowDays;
      })
      .map(([productId, stock]) => {
        const movement = outboundByProduct.get(productId);
        return {
          productId,
          sku: movement?.sku ?? balances.find((b) => b.productId === productId)?.product.sku ?? '',
          name: movement?.name ?? balances.find((b) => b.productId === productId)?.product.name ?? '',
          outboundUnits: movement?.units ?? 0,
          stock: stock.quantity,
          value: stock.value,
        };
      })
      .sort((a, b) => b.value - a.value);

    return {
      kpis: {
        totalProducts: activeProducts,
        totalStockQuantity: totalQuantity,
        totalInventoryValue: totalValue,
        lowStockProducts: lowStockCount,
        outOfStockProducts: outOfStockCount,
        activeBranches: activeBranches,
        pendingPurchaseOrders: pendingOrders,
      },
      inventoryValueByBranch: [...byBranchMap.values()].sort((a, b) => b.value - a.value),
      stockMovementTrends: [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      topFastMoving: sortedFast.slice(0, 10).map((item) => ({
        ...item,
        avgDailyOutbound: round(item.units / rules.analysisWindowDays, 2),
        trendPercent: item.prev7 > 0 ? round(((item.last7 - item.prev7) / item.prev7) * 100, 1) : null,
        stock: stockByProduct.get(item.productId)?.quantity ?? 0,
      })),
      topSlowMoving: slowCandidates.slice(0, 10),
      lowStockDistribution: [...lowByBranchMap.values()].sort((a, b) => b.count - a.count),
      recentTransactions: movements.slice(0, 8).map((m) => ({
        transactionNumber: m.transactionNumber,
        movementDate: m.movementDate,
        type: m.movementType,
        quantity: toNumber(m.quantity),
        productSku: m.product.sku,
        productName: m.product.name,
        branchCode: m.branch.code,
        branchName: m.branch.name,
      })),
      recentActivity: auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        description: log.description,
        createdAt: log.createdAt,
        user: log.user?.fullName ?? 'Sistem',
      })),
      analysisWindowDays: rules.analysisWindowDays,
    };
  }

  async movementAnalysis(query: MovementAnalysisQueryDto, user: AuthenticatedUser) {
    const rules = this.config.rules();
    const days = query.days ?? rules.analysisWindowDays;
    const branchIds = this.branchIds(query, user);
    const movements = await this.loadMovements(this.movementWhere(query, user, days));

    const outbound = new Map<string, { units: number; lastOutboundAt: Date | null; last7: number; prev7: number }>();
    const now = Date.now();
    for (const movement of movements) {
      const qty = toNumber(movement.quantity);
      if (qty >= 0) continue;
      const entry = outbound.get(movement.productId) ?? { units: 0, lastOutboundAt: null, last7: 0, prev7: 0 };
      entry.units = round(entry.units + Math.abs(qty));
      if (!entry.lastOutboundAt || movement.movementDate > entry.lastOutboundAt) entry.lastOutboundAt = movement.movementDate;
      const ageDays = (now - movement.movementDate.getTime()) / 86_400_000;
      if (ageDays <= 7) entry.last7 += Math.abs(qty);
      else if (ageDays <= 14) entry.prev7 += Math.abs(qty);
      outbound.set(movement.productId, entry);
    }

    const [products, balances] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where: {
          status: 'ACTIVE',
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
          ...(query.search ? { OR: [{ sku: { contains: query.search, mode: 'insensitive' as const } }, { name: { contains: query.search, mode: 'insensitive' as const } }] } : {}),
        },
        select: { id: true, sku: true, name: true, category: { select: { name: true } } },
        take: 5000,
      }),
      this.prisma.stockBalance.findMany({
        where: {
          ...(branchIds !== null ? { branchId: { in: branchIds } } : {}),
          ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
        },
        select: { productId: true, quantity: true, averageCost: true },
      }),
    ]);

    const stock = new Map<string, { quantity: number; value: number }>();
    for (const row of balances) {
      const entry = stock.get(row.productId) ?? { quantity: 0, value: 0 };
      entry.quantity = round(entry.quantity + toNumber(row.quantity));
      entry.value = round(entry.value + toNumber(row.quantity) * toNumber(row.averageCost), 2);
      stock.set(row.productId, entry);
    }

    const classified = products.map((product) => {
      const data = outbound.get(product.id);
      const units = data?.units ?? 0;
      const avgDaily = round(units / days, 2);
      let classification: 'FAST_MOVING' | 'NORMAL' | 'SLOW_MOVING' | 'NON_MOVING';
      if (!data || units === 0) classification = 'NON_MOVING';
      else if (avgDaily >= rules.fastMovingMinDaily) classification = 'FAST_MOVING';
      else if (avgDaily <= rules.slowMovingMaxDaily) classification = 'SLOW_MOVING';
      else classification = 'NORMAL';
      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category.name,
        totalOutbound: units,
        avgDailyOutbound: avgDaily,
        lastOutboundAt: data?.lastOutboundAt ?? null,
        daysSinceLastOutbound: data?.lastOutboundAt ? Math.floor((now - data.lastOutboundAt.getTime()) / 86_400_000) : null,
        trendPercent: data && data.prev7 > 0 ? round(((data.last7 - data.prev7) / data.prev7) * 100, 1) : null,
        stock: stock.get(product.id)?.quantity ?? 0,
        stockValue: stock.get(product.id)?.value ?? 0,
        classification,
        hasHistory: Boolean(data),
      };
    });

    return {
      periodDays: days,
      rules: rules.description,
      thresholds: {
        fastMovingMinDaily: rules.fastMovingMinDaily,
        slowMovingMaxDaily: rules.slowMovingMaxDaily,
      },
      fastMoving: classified
        .filter((item) => item.classification === 'FAST_MOVING')
        .sort((a, b) => b.totalOutbound - a.totalOutbound)
        .slice(0, 20),
      slowMoving: classified
        .filter((item) => item.classification === 'SLOW_MOVING')
        .sort((a, b) => a.avgDailyOutbound - b.avgDailyOutbound)
        .slice(0, 20),
      nonMoving: classified
        .filter((item) => item.classification === 'NON_MOVING')
        .sort((a, b) => b.stockValue - a.stockValue)
        .slice(0, 20),
      summary: {
        totalProducts: classified.length,
        fastMovingCount: classified.filter((item) => item.classification === 'FAST_MOVING').length,
        slowMovingCount: classified.filter((item) => item.classification === 'SLOW_MOVING').length,
        nonMovingCount: classified.filter((item) => item.classification === 'NON_MOVING').length,
        valueTiedInNonMoving: round(
          classified.filter((item) => item.classification === 'NON_MOVING').reduce((sum, item) => sum + item.stockValue, 0),
          2,
        ),
      },
    };
  }

  async reorderRecommendations(query: ReorderQueryDto, user: AuthenticatedUser) {
    const rules = this.config.rules();
    const branchIds = this.branchIds(query, user);
    const [balances, movements] = await Promise.all([
      this.prisma.stockBalance.findMany({
        where: {
          ...(branchIds !== null ? { branchId: { in: branchIds } } : {}),
          ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
          product: { status: 'ACTIVE' },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              unitOfMeasure: true,
              minStock: true,
              targetStock: true,
              supplierProducts: {
                include: { supplier: { select: { name: true, status: true } } },
                orderBy: [{ isPreferred: 'desc' }, { purchasePrice: 'asc' }],
              },
            },
          },
        },
      }),
      this.loadMovements(this.movementWhere(query, user, 30)),
    ]);

    const outboundByKey = new Map<string, { units: number; count: number }>();
    for (const movement of movements) {
      const qty = toNumber(movement.quantity);
      if (qty >= 0) continue;
      const key = `${movement.branchId}:${movement.productId}`;
      const entry = outboundByKey.get(key) ?? { units: 0, count: 0 };
      entry.units = round(entry.units + Math.abs(qty));
      entry.count += 1;
      outboundByKey.set(key, entry);
    }

    const policies = await this.prisma.reorderPolicy.findMany({
      where: branchIds !== null ? { branchId: { in: branchIds } } : {},
    });
    const policyMap = new Map(policies.map((p) => [`${p.branchId}:${p.productId}`, p]));

    const uniqueBranches = [...new Set(balances.map((row) => row.branchId))];
    const uniqueProducts = [...new Set(balances.map((row) => row.productId))];
    const incoming = await this.inventory.getIncomingMap(uniqueBranches, uniqueProducts);

    const recommendations = balances.map((row) => {
      const key = `${row.branchId}:${row.productId}`;
      const demand = outboundByKey.get(key) ?? { units: 0, count: 0 };
      const avgDaily = round(demand.units / 30, 2);
      const policy = policyMap.get(key);
      const preferred = row.product.supplierProducts.find((sp) => sp.isPreferred && sp.supplier.status === 'ACTIVE')
        ?? row.product.supplierProducts.find((sp) => sp.supplier.status === 'ACTIVE');
      const leadTimeDays = policy?.leadTimeDays ?? preferred?.leadTimeDays ?? rules.defaultLeadTimeDays;
      const safetyStock = policy ? toNumber(policy.safetyStock) : toNumber(row.product.minStock);
      const targetStock = toNumber(policy?.targetStock ?? row.product.targetStock);
      const current = toNumber(row.quantity);
      const incomingQty = incoming.get(key) ?? 0;
      const leadTimeDemand = round(avgDaily * leadTimeDays, 2);
      const reorderPoint = round(leadTimeDemand + safetyStock, 2);
      const suggested = round(Math.max(0, targetStock - current - incomingQty), 2);
      const shortage = round(Math.max(0, reorderPoint - current - incomingQty), 2);
      const price = toNumber(preferred?.purchasePrice);
      const urgency = row.stockStatus === 'OUT_OF_STOCK' ? 'HIGH' : row.stockStatus === 'LOW_STOCK' ? 'MEDIUM' : shortage > 0 ? 'MEDIUM' : 'LOW';
      return {
        branchId: row.branchId,
        branchCode: row.branch.code,
        branchName: row.branch.name,
        productId: row.productId,
        sku: row.product.sku,
        name: row.product.name,
        unitOfMeasure: row.product.unitOfMeasure,
        currentStock: current,
        incomingStock: incomingQty,
        status: row.stockStatus,
        avgDailyOutbound: avgDaily,
        outboundLast30Days: demand.units,
        movementRecords: demand.count,
        leadTimeDays,
        safetyStock,
        leadTimeDemand,
        reorderPoint,
        targetStock,
        suggestedReorderQuantity: suggested,
        estimatedShortage: shortage,
        estimatedPurchaseValue: round(suggested * price, 2),
        preferredSupplier: preferred
          ? {
              id: preferred.supplierId,
              name: preferred.supplier.name,
              price: toNumber(preferred.purchasePrice),
              minOrderQuantity: toNumber(preferred.minOrderQuantity),
              leadTimeDays: preferred.leadTimeDays,
            }
          : null,
        alternativeSuppliers: row.product.supplierProducts
          .filter((sp) => sp.supplierId !== preferred?.supplierId && sp.supplier.status === 'ACTIVE')
          .slice(0, 3)
          .map((sp) => ({ id: sp.supplierId, name: sp.supplier.name, price: toNumber(sp.purchasePrice), leadTimeDays: sp.leadTimeDays })),
        urgency,
        dataBased: demand.count > 0,
        basis: demand.count > 0
          ? 'Berdasarkan riwayat outbound 30 hari terakhir dan kebijakan stok'
          : 'Berdasarkan kebijakan stok manual — tidak ada riwayat pergerakan yang cukup',
        calculation: {
          formula: 'ROP = (Outbound 30 hari / 30 x Lead Time) + Safety Stock; Qty = max(0, Target - Stok - Stok Datang)',
          values: {
            outbound30: demand.units,
            avgDaily,
            leadTimeDays,
            safetyStock,
            leadTimeDemand,
            reorderPoint,
            targetStock,
            currentStock: current,
            incomingStock: incomingQty,
          },
        },
      };
    });

    const filtered = query.onlyNeeded === false
      ? recommendations
      : recommendations.filter((item) => item.suggestedReorderQuantity > 0 || item.estimatedShortage > 0);
    filtered.sort((a, b) => b.estimatedShortage - a.estimatedShortage || b.suggestedReorderQuantity - a.suggestedReorderQuantity);

    return {
      generatedAt: new Date(),
      methodology: rules.description,
      totalRecommendations: filtered.length,
      items: filtered.slice(0, 200),
    };
  }

  async branchComparison(query: AnalyticsQueryDto, user: AuthenticatedUser) {
    const branchIds = this.branchIds(query, user);
    const [balances, movements, branches] = await Promise.all([
      this.prisma.stockBalance.findMany({
        where: {
          ...(branchIds !== null ? { branchId: { in: branchIds } } : {}),
          ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
        },
        include: { branch: { select: { id: true, code: true, name: true } } },
      }),
      this.loadMovements(this.movementWhere(query, user, 30)),
      this.prisma.branch.findMany({
        where: { status: 'ACTIVE', ...(branchIds !== null ? { id: { in: branchIds } } : {}) },
        select: { id: true, code: true, name: true, city: true },
        orderBy: { code: 'asc' },
      }),
    ]);

    return branches.map((branch) => {
      const rows = balances.filter((row) => row.branchId === branch.id);
      const branchMovements = movements.filter((row) => row.branchId === branch.id);
      const inbound = round(branchMovements.filter((m) => toNumber(m.quantity) > 0).reduce((sum, m) => sum + toNumber(m.quantity), 0));
      const outbound = round(branchMovements.filter((m) => toNumber(m.quantity) < 0).reduce((sum, m) => sum + Math.abs(toNumber(m.quantity)), 0));
      return {
        ...branch,
        productCount: rows.length,
        stockQuantity: round(rows.reduce((sum, row) => sum + toNumber(row.quantity), 0)),
        stockValue: round(rows.reduce((sum, row) => sum + toNumber(row.quantity) * toNumber(row.averageCost), 0), 2),
        lowStockCount: rows.filter((row) => row.stockStatus === 'LOW_STOCK').length,
        outOfStockCount: rows.filter((row) => row.stockStatus === 'OUT_OF_STOCK').length,
        inboundLast30Days: inbound,
        outboundLast30Days: outbound,
      };
    });
  }
}
