import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PurchaseOrderStatus } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { InventoryService } from '@/modules/inventory/inventory.service';
import { assertBranchAccess, resolveBranchScope } from '@/common/guards/roles.guard';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { DomainException } from '@/common/domain.exception';
import { endOfDay, generateDocumentNumber, parseOptionalDate, round, startOfDay, toNumber } from '@/common/utils';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type {
  CreatePurchaseOrderDto,
  PurchaseOrderQueryDto,
  ReceivePurchaseOrderDto,
  UpdatePurchaseOrderDto,
} from './dto/purchase-order.dto';

const TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  DRAFT: ['ORDERED', 'CANCELLED'],
  ORDERED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['RECEIVED'],
  RECEIVED: [],
  CANCELLED: [],
};

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: PurchaseOrderQueryDto, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const from = parseOptionalDate(query.from);
    const to = parseOptionalDate(query.to);
    const where: Prisma.PurchaseOrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.branchId ? { destinationBranchId: query.branchId } : scope !== null ? { destinationBranchId: { in: scope } } : {}),
      ...(from || to
        ? { orderDate: { ...(from ? { gte: startOfDay(from) } : {}), ...(to ? { lte: endOfDay(to) } : {}) } }
        : {}),
      ...(query.search ? { poNumber: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    if (query.branchId) assertBranchAccess(user, query.branchId);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        orderBy: { orderDate: query.sortOrder === 'asc' ? 'asc' : 'desc' },
        ...skipTake(query.page, query.pageSize),
        include: {
          supplier: { select: { code: true, name: true } },
          destinationBranch: { select: { code: true, name: true } },
          createdBy: { select: { fullName: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        poNumber: row.poNumber,
        supplierId: row.supplierId,
        supplierCode: row.supplier.code,
        supplierName: row.supplier.name,
        destinationBranchId: row.destinationBranchId,
        branchCode: row.destinationBranch.code,
        branchName: row.destinationBranch.name,
        orderDate: row.orderDate,
        expectedDeliveryDate: row.expectedDeliveryDate,
        status: row.status,
        subtotal: toNumber(row.subtotal),
        totalAmount: toNumber(row.totalAmount),
        itemCount: row._count.items,
        createdBy: row.createdBy.fullName,
        createdAt: row.createdAt,
      })),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, code: true, name: true, contactPerson: true } },
        destinationBranch: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true, unitOfMeasure: true } } },
          orderBy: { product: { name: 'asc' } },
        },
        receipts: {
          orderBy: { receivedAt: 'desc' },
          include: { items: true, receivedBy: { select: { fullName: true } } },
        },
      },
    });
    if (!po) throw new NotFoundException('Purchase order tidak ditemukan');
    if (scope !== null && !scope.includes(po.destinationBranchId)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke purchase order ini');
    }
    return {
      id: po.id,
      poNumber: po.poNumber,
      supplier: po.supplier,
      destinationBranch: po.destinationBranch,
      orderDate: po.orderDate,
      expectedDeliveryDate: po.expectedDeliveryDate,
      status: po.status,
      notes: po.notes,
      subtotal: toNumber(po.subtotal),
      totalAmount: toNumber(po.totalAmount),
      createdBy: po.createdBy,
      submittedAt: po.submittedAt,
      completedAt: po.completedAt,
      cancelledAt: po.cancelledAt,
      createdAt: po.createdAt,
      updatedAt: po.updatedAt,
      items: po.items.map((item) => ({
        id: item.id,
        product: item.product,
        quantity: toNumber(item.quantity),
        receivedQuantity: toNumber(item.receivedQuantity),
        remainingQuantity: round(toNumber(item.quantity) - toNumber(item.receivedQuantity)),
        unitPrice: toNumber(item.unitPrice),
        lineTotal: toNumber(item.lineTotal),
      })),
      receipts: po.receipts.map((receipt) => ({
        id: receipt.id,
        receiptNumber: receipt.receiptNumber,
        receivedAt: receipt.receivedAt,
        receivedBy: receipt.receivedBy.fullName,
        notes: receipt.notes,
        items: receipt.items.map((item) => ({
          purchaseOrderItemId: item.purchaseOrderItemId,
          quantity: toNumber(item.quantity),
          unitCost: toNumber(item.unitCost),
        })),
      })),
    };
  }

  async create(dto: CreatePurchaseOrderDto, user: AuthenticatedUser) {
    assertBranchAccess(user, dto.destinationBranchId);
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId }, select: { id: true } });
    if (!supplier) throw new NotFoundException('Supplier tidak ditemukan');
    if (!dto.items.length) throw new DomainException('Purchase order harus memiliki item', 'EMPTY_ORDER');
    const uniqueProducts = [...new Set(dto.items.map((item) => item.productId))];
    const count = await this.prisma.product.count({ where: { id: { in: uniqueProducts } } });
    if (count !== uniqueProducts.length) throw new NotFoundException('Sebagian produk tidak ditemukan');
    const subtotal = round(
      dto.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
      2,
    );

    const created = await this.prisma.purchaseOrder.create({
      data: {
        poNumber: generateDocumentNumber('PO'),
        supplierId: dto.supplierId,
        destinationBranchId: dto.destinationBranchId,
        orderDate: parseOptionalDate(dto.orderDate) ?? new Date(),
        expectedDeliveryDate: parseOptionalDate(dto.expectedDeliveryDate),
        notes: dto.notes,
        subtotal,
        totalAmount: subtotal,
        createdById: user.id,
        status: 'DRAFT',
        items: {
          create: dto.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: round(item.quantity * item.unitPrice, 2),
          })),
        },
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'PurchaseOrder', entityId: created.id, newValues: { poNumber: created.poNumber, total: subtotal } });
    return this.findOne(created.id, user);
  }

  async update(id: string, dto: UpdatePurchaseOrderDto, user: AuthenticatedUser) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
    if (!po) throw new NotFoundException('Purchase order tidak ditemukan');
    assertBranchAccess(user, po.destinationBranchId);
    if (po.status !== 'DRAFT') throw new DomainException('Hanya purchase order berstatus Draft yang dapat diubah', 'INVALID_TRANSITION');

    const items = dto.items ?? po.items.map((item) => ({ productId: item.productId, quantity: toNumber(item.quantity), unitPrice: toNumber(item.unitPrice) }));
    const subtotal = round(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0), 2);
    await this.prisma.$transaction(async (tx) => {
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId ? { supplierId: dto.supplierId } : {}),
          ...(dto.destinationBranchId ? { destinationBranchId: dto.destinationBranchId } : {}),
          ...(dto.orderDate ? { orderDate: parseOptionalDate(dto.orderDate)! } : {}),
          ...(dto.expectedDeliveryDate !== undefined ? { expectedDeliveryDate: parseOptionalDate(dto.expectedDeliveryDate) ?? null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          subtotal,
          totalAmount: subtotal,
        },
      });
      if (dto.items?.length) {
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await tx.purchaseOrderItem.createMany({
          data: dto.items.map((item) => ({
            purchaseOrderId: id,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: round(item.quantity * item.unitPrice, 2),
          })),
        });
      }
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'PurchaseOrder', entityId: id, previousValues: { total: toNumber(po.totalAmount) }, newValues: { total: subtotal } });
    return this.findOne(id, user);
  }

  async submit(id: string, user: AuthenticatedUser) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw new NotFoundException('Purchase order tidak ditemukan');
    assertBranchAccess(user, po.destinationBranchId);
    if (!TRANSITIONS[po.status].includes('ORDERED')) {
      throw new DomainException('Purchase order tidak dapat disubmit', 'INVALID_TRANSITION');
    }
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'ORDERED', submittedAt: new Date() },
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'PurchaseOrder', entityId: id, newValues: { status: 'ORDERED' } });
    return this.findOne(id, user);
  }

  async cancel(id: string, user: AuthenticatedUser) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw new NotFoundException('Purchase order tidak ditemukan');
    assertBranchAccess(user, po.destinationBranchId);
    if (!TRANSITIONS[po.status].includes('CANCELLED')) {
      throw new DomainException('Purchase order tidak dapat dibatalkan', 'INVALID_TRANSITION');
    }
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    await this.audit.log({ action: 'CANCEL', entityType: 'PurchaseOrder', entityId: id, previousValues: { status: po.status }, newValues: { status: 'CANCELLED' } });
    return this.findOne(id, user);
  }

  async receive(id: string, dto: ReceivePurchaseOrderDto, user: AuthenticatedUser) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!po) throw new NotFoundException('Purchase order tidak ditemukan');
    assertBranchAccess(user, po.destinationBranchId);
    if (!['ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new DomainException('Purchase order tidak dalam status yang dapat diterima', 'INVALID_TRANSITION');
    }
    if (!dto.items.length) throw new DomainException('Tidak ada barang yang diterima', 'EMPTY_RECEIPT');

    const itemMap = new Map(po.items.map((item) => [item.id, item]));
    const receivedMap = new Map(po.items.map((item) => [item.id, toNumber(item.receivedQuantity)]));
    let finalStatus: PurchaseOrderStatus = po.status;

    await this.prisma.withTransaction(async (tx) => {
      const receipt = await tx.purchaseReceipt.create({
        data: {
          receiptNumber: generateDocumentNumber('REC'),
          purchaseOrderId: id,
          receivedById: user.id,
          notes: dto.notes,
        },
      });
      for (const received of dto.items) {
        const item = itemMap.get(received.itemId);
        if (!item) throw new DomainException('Item purchase order tidak ditemukan', 'INVALID_ITEM');
        const already = receivedMap.get(item.id) ?? 0;
        const ordered = toNumber(item.quantity);
        const next = round(already + received.quantity);
        if (next > ordered + 1e-9) {
          throw new DomainException(
            `Jumlah diterima melebihi jumlah pesanan untuk ${item.productId}`,
            'OVER_RECEIVE',
            422,
            { ordered, alreadyReceived: already, requested: received.quantity },
          );
        }
        const unitCost = received.unitCost ?? toNumber(item.unitPrice);
        await this.inventory.recordMovement(tx, {
          productId: item.productId,
          branchId: po.destinationBranchId,
          type: 'PURCHASE_RECEIVED',
          quantity: received.quantity,
          unitCost,
          referenceNumber: po.poNumber,
          notes: `Penerimaan ${po.poNumber}${dto.notes ? ` — ${dto.notes}` : ''}`,
          userId: user.id,
        });
        await tx.purchaseOrderItem.update({ where: { id: item.id }, data: { receivedQuantity: next } });
        await tx.purchaseReceiptItem.create({
          data: {
            receiptId: receipt.id,
            purchaseOrderItemId: item.id,
            quantity: received.quantity,
            unitCost,
          },
        });
        receivedMap.set(item.id, next);
      }
      const allItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: id } });
      const complete = allItems.every((item) => toNumber(item.receivedQuantity) >= toNumber(item.quantity) - 1e-9);
      finalStatus = complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: finalStatus, ...(complete ? { completedAt: new Date() } : {}) },
      });
    });
    await this.audit.log({ action: 'RECEIVE', entityType: 'PurchaseOrder', entityId: id, newValues: { status: finalStatus, items: dto.items } });
    return this.findOne(id, user);
  }

  async findForExport(query: PurchaseOrderQueryDto, user: AuthenticatedUser) {
    const result = await this.findAll({ ...query, page: 1, pageSize: 200 }, user);
    return result.items;
  }
}
