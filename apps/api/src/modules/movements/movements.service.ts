import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { resolveBranchScope } from '@/common/guards/roles.guard';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { endOfDay, parseOptionalDate, startOfDay, toNumber } from '@/common/utils';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { MovementQueryDto } from './dto/movement.dto';

@Injectable()
export class MovementsService {
  constructor(private readonly prisma: PrismaService) {}

  buildWhere(query: MovementQueryDto, user: AuthenticatedUser): Prisma.StockMovementWhereInput {
    const scope = resolveBranchScope(user);
    if (query.branchId && scope !== null && !scope.includes(query.branchId)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke cabang ini');
    }
    const from = parseOptionalDate(query.from);
    const to = parseOptionalDate(query.to);
    return {
      ...(scope !== null ? { branchId: { in: scope } } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.type ? { movementType: query.type } : {}),
      ...(query.referenceNumber ? { referenceNumber: { contains: query.referenceNumber, mode: 'insensitive' as const } } : {}),
      ...(from || to
        ? { movementDate: { ...(from ? { gte: startOfDay(from) } : {}), ...(to ? { lte: endOfDay(to) } : {}) } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { transactionNumber: { contains: query.search, mode: 'insensitive' as const } },
              { product: { sku: { contains: query.search, mode: 'insensitive' as const } } },
              { product: { name: { contains: query.search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
  }

  async findAll(query: MovementQueryDto, user: AuthenticatedUser) {
    const where = this.buildWhere(query, user);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        orderBy: { movementDate: query.sortOrder === 'asc' ? 'asc' : 'desc' },
        ...skipTake(query.page, query.pageSize),
        include: {
          product: { select: { sku: true, name: true, unitOfMeasure: true } },
          branch: { select: { code: true, name: true } },
          createdBy: { select: { fullName: true } },
        },
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return {
      items: rows.map((row) => this.toDto(row)),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findForExport(query: MovementQueryDto, user: AuthenticatedUser) {
    const where = this.buildWhere({ ...query, page: 1, pageSize: 1 }, user);
    const rows = await this.prisma.stockMovement.findMany({
      where,
      orderBy: { movementDate: 'desc' },
      take: 10_000,
      include: {
        product: { select: { sku: true, name: true, unitOfMeasure: true } },
        branch: { select: { code: true, name: true } },
        createdBy: { select: { fullName: true } },
      },
    });
    return rows.map((row) => this.toDto(row));
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const movement = await this.prisma.stockMovement.findUnique({
      where: { id },
      include: {
        product: { select: { sku: true, name: true, unitOfMeasure: true } },
        branch: { select: { code: true, name: true } },
        createdBy: { select: { fullName: true } },
      },
    });
    if (!movement) throw new NotFoundException('Transaksi tidak ditemukan');
    if (scope !== null && !scope.includes(movement.branchId)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke transaksi ini');
    }
    return this.toDto(movement);
  }

  private toDto(row: {
    id: string;
    transactionNumber: string;
    productId: string;
    branchId: string;
    movementType: string;
    quantity: Prisma.Decimal;
    previousStock: Prisma.Decimal;
    resultingStock: Prisma.Decimal;
    unitCost: Prisma.Decimal | null;
    referenceNumber: string | null;
    notes: string | null;
    movementDate: Date;
    createdAt: Date;
    product: { sku: string; name: string; unitOfMeasure: string };
    branch: { code: string; name: string };
    createdBy: { fullName: string };
  }) {
    return {
      id: row.id,
      transactionNumber: row.transactionNumber,
      productId: row.productId,
      productSku: row.product.sku,
      productName: row.product.name,
      unitOfMeasure: row.product.unitOfMeasure,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      movementType: row.movementType,
      quantity: toNumber(row.quantity),
      previousStock: toNumber(row.previousStock),
      resultingStock: toNumber(row.resultingStock),
      unitCost: toNumber(row.unitCost),
      referenceNumber: row.referenceNumber,
      notes: row.notes,
      movementDate: row.movementDate,
      createdAt: row.createdAt,
      createdByName: row.createdBy.fullName,
    };
  }
}
