import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TransferStatus, type StockMovement } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { InventoryService } from '@/modules/inventory/inventory.service';
import { assertBranchAccess, resolveBranchScope } from '@/common/guards/roles.guard';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { DomainException } from '@/common/domain.exception';
import { generateDocumentNumber, round, toNumber } from '@/common/utils';
import { MANAGER_ROLES } from '@/common/roles';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { CreateTransferDto, ReceiveTransferDto, TransferQueryDto, UpdateTransferDto } from './dto/transfer.dto';

const ALLOWED_TRANSITIONS: Record<TransferStatus, TransferStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['PARTIALLY_RECEIVED', 'COMPLETED'],
  PARTIALLY_RECEIVED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: TransferQueryDto, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const where: Prisma.StockTransferWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.branchId
        ? { OR: [{ sourceBranchId: query.branchId }, { destinationBranchId: query.branchId }] }
        : scope !== null
          ? { OR: [{ sourceBranchId: { in: scope } }, { destinationBranchId: { in: scope } }] }
          : {}),
      ...(query.search
        ? { transferNumber: { contains: query.search, mode: 'insensitive' as const } }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockTransfer.findMany({
        where,
        orderBy: { createdAt: query.sortOrder === 'asc' ? 'asc' : 'desc' },
        ...skipTake(query.page, query.pageSize),
        include: {
          sourceBranch: { select: { code: true, name: true } },
          destinationBranch: { select: { code: true, name: true } },
          requestedBy: { select: { fullName: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.stockTransfer.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        transferNumber: row.transferNumber,
        sourceBranchId: row.sourceBranchId,
        sourceBranchCode: row.sourceBranch.code,
        sourceBranchName: row.sourceBranch.name,
        destinationBranchId: row.destinationBranchId,
        destinationBranchCode: row.destinationBranch.code,
        destinationBranchName: row.destinationBranch.name,
        status: row.status,
        requestedBy: row.requestedBy.fullName,
        itemCount: row._count.items,
        notes: row.notes,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        dispatchedAt: row.dispatchedAt,
        receivedAt: row.receivedAt,
      })),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: {
        sourceBranch: { select: { id: true, code: true, name: true } },
        destinationBranch: { select: { id: true, code: true, name: true } },
        requestedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true, unitOfMeasure: true } } },
          orderBy: { product: { name: 'asc' } },
        },
      },
    });
    if (!transfer) throw new NotFoundException('Transfer tidak ditemukan');
    if (scope !== null && !scope.includes(transfer.sourceBranchId) && !scope.includes(transfer.destinationBranchId)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke transfer ini');
    }
    const movements = await this.prisma.stockMovement.findMany({
      where: { referenceNumber: transfer.transferNumber },
      orderBy: { movementDate: 'asc' },
      include: { branch: { select: { code: true, name: true } } },
    });
    return {
      id: transfer.id,
      transferNumber: transfer.transferNumber,
      status: transfer.status,
      sourceBranch: transfer.sourceBranch,
      destinationBranch: transfer.destinationBranch,
      requestedBy: transfer.requestedBy,
      approvedBy: transfer.approvedBy,
      notes: transfer.notes,
      approvedAt: transfer.approvedAt,
      dispatchedAt: transfer.dispatchedAt,
      receivedAt: transfer.receivedAt,
      cancelledAt: transfer.cancelledAt,
      createdAt: transfer.createdAt,
      updatedAt: transfer.updatedAt,
      items: transfer.items.map((item) => ({
        id: item.id,
        product: item.product,
        requestedQuantity: toNumber(item.requestedQuantity),
        dispatchedQuantity: toNumber(item.dispatchedQuantity),
        receivedQuantity: toNumber(item.receivedQuantity),
        remainingQuantity: round(toNumber(item.dispatchedQuantity) - toNumber(item.receivedQuantity)),
        unitCost: toNumber(item.unitCost),
        notes: item.notes,
      })),
      timeline: this.buildTimeline(transfer.status, transfer, movements),
    };
  }

  async create(dto: CreateTransferDto, user: AuthenticatedUser) {
    assertBranchAccess(user, dto.sourceBranchId);
    assertBranchAccess(user, dto.destinationBranchId);
    if (dto.sourceBranchId === dto.destinationBranchId) {
      throw new DomainException('Cabang asal dan tujuan harus berbeda', 'SAME_BRANCH');
    }
    if (!dto.items.length) throw new DomainException('Transfer harus memiliki minimal satu produk', 'EMPTY_TRANSFER');
    const uniqueProducts = [...new Set(dto.items.map((item) => item.productId))];
    const count = await this.prisma.product.count({ where: { id: { in: uniqueProducts }, status: 'ACTIVE' } });
    if (count !== uniqueProducts.length) throw new NotFoundException('Sebagian produk tidak ditemukan atau tidak aktif');

    const created = await this.prisma.stockTransfer.create({
      data: {
        transferNumber: generateDocumentNumber('TRF'),
        sourceBranchId: dto.sourceBranchId,
        destinationBranchId: dto.destinationBranchId,
        notes: dto.notes,
        requestedById: user.id,
        status: 'DRAFT',
        items: {
          create: dto.items.map((item) => ({
            productId: item.productId,
            requestedQuantity: item.requestedQuantity,
          })),
        },
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'StockTransfer', entityId: created.id, newValues: { transferNumber: created.transferNumber } });
    return this.findOne(created.id, user);
  }

  async updateDraft(id: string, dto: UpdateTransferDto, user: AuthenticatedUser) {
    const transfer = await this.prisma.stockTransfer.findUnique({ where: { id }, include: { items: true } });
    if (!transfer) throw new NotFoundException('Transfer tidak ditemukan');
    assertBranchAccess(user, transfer.sourceBranchId);
    if (transfer.status !== 'DRAFT') throw new DomainException('Hanya transfer berstatus Draft yang dapat diubah', 'INVALID_TRANSITION');
    if (dto.sourceBranchId === transfer.destinationBranchId || dto.destinationBranchId === transfer.sourceBranchId) {
      throw new DomainException('Cabang asal dan tujuan harus berbeda', 'SAME_BRANCH');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.stockTransfer.update({
        where: { id },
        data: {
          ...(dto.sourceBranchId ? { sourceBranchId: dto.sourceBranchId } : {}),
          ...(dto.destinationBranchId ? { destinationBranchId: dto.destinationBranchId } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
      });
      if (dto.items?.length) {
        await tx.stockTransferItem.deleteMany({ where: { transferId: id } });
        await tx.stockTransferItem.createMany({
          data: dto.items.map((item) => ({
            transferId: id,
            productId: item.productId,
            requestedQuantity: item.requestedQuantity,
          })),
        });
      }
    });
    return this.findOne(id, user);
  }

  async changeStatus(id: string, target: TransferStatus, user: AuthenticatedUser, extra?: { approved?: boolean }) {
    const transfer = await this.prisma.stockTransfer.findUnique({ where: { id } });
    if (!transfer) throw new NotFoundException('Transfer tidak ditemukan');
    assertBranchAccess(user, transfer.sourceBranchId);
    if (extra?.approved && transfer.approvedAt) {
      throw new DomainException('Transfer sudah disetujui', 'ALREADY_APPROVED');
    }
    if (!extra?.approved && !ALLOWED_TRANSITIONS[transfer.status].includes(target)) {
      throw new DomainException(
        `Transisi status ${transfer.status} ke ${target} tidak diizinkan`,
        'INVALID_TRANSITION',
        422,
        { current: transfer.status, target },
      );
    }
    const updated = await this.prisma.stockTransfer.update({
      where: { id },
      data: {
        status: target,
        ...(extra?.approved ? { approvedById: user.id, approvedAt: new Date() } : {}),
        ...(target === 'CANCELLED' ? { cancelledAt: new Date() } : {}),
      },
    });
    await this.audit.log({
      action: target === 'CANCELLED' ? 'CANCEL' : extra?.approved ? 'APPROVE' : 'UPDATE',
      entityType: 'StockTransfer',
      entityId: id,
      previousValues: { status: transfer.status },
      newValues: { status: target },
    });
    return this.findOne(id, user);
  }

  async dispatch(id: string, user: AuthenticatedUser) {
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!transfer) throw new NotFoundException('Transfer tidak ditemukan');
    assertBranchAccess(user, transfer.sourceBranchId);
    if (transfer.status !== 'PENDING_APPROVAL') {
      throw new DomainException('Transfer harus disetujui terlebih dahulu', 'NOT_APPROVED');
    }
    if (!transfer.approvedAt) {
      if (!MANAGER_ROLES.includes(user.role)) throw new ForbiddenException('Persetujuan diperlukan oleh manager');
      await this.prisma.stockTransfer.update({
        where: { id },
        data: { approvedById: user.id, approvedAt: new Date() },
      });
    }
    await this.prisma.withTransaction(async (tx) => {
      for (const item of transfer.items) {
        const movement = await this.inventory.recordMovement(tx, {
          productId: item.productId,
          branchId: transfer.sourceBranchId,
          type: 'TRANSFER_OUT',
          quantity: -toNumber(item.requestedQuantity),
          referenceNumber: transfer.transferNumber,
          notes: `Transfer keluar ke ${transfer.destinationBranchId}`,
          userId: user.id,
        });
        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: {
            dispatchedQuantity: item.requestedQuantity,
            unitCost: movement.unitCost ?? item.unitCost,
          },
        });
      }
      await tx.stockTransfer.update({
        where: { id },
        data: { status: 'IN_TRANSIT', dispatchedAt: new Date() },
      });
    });
    await this.audit.log({ action: 'DISPATCH', entityType: 'StockTransfer', entityId: id, newValues: { status: 'IN_TRANSIT' } });
    return this.findOne(id, user);
  }

  async receive(id: string, dto: ReceiveTransferDto, user: AuthenticatedUser) {
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!transfer) throw new NotFoundException('Transfer tidak ditemukan');
    assertBranchAccess(user, transfer.destinationBranchId);
    if (!['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status)) {
      throw new DomainException('Transfer tidak dalam status yang dapat diterima', 'INVALID_TRANSITION');
    }
    if (!dto.items.length) throw new DomainException('Tidak ada item yang diterima', 'EMPTY_RECEIPT');

    const itemsById = new Map(transfer.items.map((item) => [item.id, item]));
    const receivedMap = new Map(transfer.items.map((item) => [item.id, toNumber(item.receivedQuantity)]));
    let finalStatus: TransferStatus = transfer.status;
    await this.prisma.withTransaction(async (tx) => {
      for (const received of dto.items) {
        const item = itemsById.get(received.itemId);
        if (!item) throw new DomainException('Item transfer tidak ditemukan', 'INVALID_ITEM');
        const alreadyReceived = receivedMap.get(item.id) ?? 0;
        const dispatched = toNumber(item.dispatchedQuantity);
        const nextReceived = round(alreadyReceived + received.quantity);
        if (nextReceived > dispatched + 1e-9) {
          throw new DomainException(
            `Jumlah diterima melebihi jumlah dikirim untuk produk ${item.productId}`,
            'OVER_RECEIVE',
            422,
            { dispatched, alreadyReceived, requested: received.quantity },
          );
        }
        await this.inventory.recordMovement(tx, {
          productId: item.productId,
          branchId: transfer.destinationBranchId,
          type: 'TRANSFER_IN',
          quantity: received.quantity,
          unitCost: toNumber(item.unitCost),
          referenceNumber: transfer.transferNumber,
          notes: `Transfer masuk dari ${transfer.sourceBranchId}${dto.notes ? ` — ${dto.notes}` : ''}`,
          userId: user.id,
        });
        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: { receivedQuantity: nextReceived },
        });
        receivedMap.set(item.id, nextReceived);
      }
      const allItems = await tx.stockTransferItem.findMany({ where: { transferId: id } });
      const complete = allItems.every(
        (item) => toNumber(item.receivedQuantity) >= toNumber(item.dispatchedQuantity) - 1e-9,
      );
      finalStatus = complete ? 'COMPLETED' : 'PARTIALLY_RECEIVED';
      await tx.stockTransfer.update({
        where: { id },
        data: {
          status: finalStatus,
          ...(complete ? { receivedAt: new Date() } : {}),
        },
      });
    });
    await this.audit.log({ action: 'RECEIVE', entityType: 'StockTransfer', entityId: id, newValues: { status: finalStatus, items: dto.items } });
    return this.findOne(id, user);
  }

  private buildTimeline(
    status: TransferStatus,
    transfer: {
      createdAt: Date;
      approvedAt: Date | null;
      dispatchedAt: Date | null;
      receivedAt: Date | null;
      cancelledAt: Date | null;
    },
    movements: Array<StockMovement & { branch: { code: string; name: string } }>,
  ) {
    const events: Array<{ status: string; at: Date | null; label: string; detail?: string }> = [
      { status: 'DRAFT', at: transfer.createdAt, label: 'Permintaan dibuat' },
      { status: 'PENDING_APPROVAL', at: transfer.approvedAt, label: 'Disetujui' },
      { status: 'IN_TRANSIT', at: transfer.dispatchedAt, label: 'Dikirim' },
    ];
    for (const movement of movements) {
      events.push({
        status: movement.movementType,
        at: movement.movementDate,
        label: movement.movementType === 'TRANSFER_OUT' ? 'Stok dikurangi di asal' : 'Stok diterima di tujuan',
        detail: `${movement.branch.code} · ${toNumber(movement.quantity)} unit · ${movement.transactionNumber}`,
      });
    }
    if (status === 'COMPLETED' && transfer.receivedAt) {
      events.push({ status: 'COMPLETED', at: transfer.receivedAt, label: 'Transfer selesai' });
    }
    if (status === 'CANCELLED' && transfer.cancelledAt) {
      events.push({ status: 'CANCELLED', at: transfer.cancelledAt, label: 'Transfer dibatalkan' });
    }
    return events.sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  }
}
