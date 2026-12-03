import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { DomainException } from '@/common/domain.exception';
import { parseOptionalDate, toNumber } from '@/common/utils';
import type { CreateSupplierDto, PriceHistoryDto, SupplierProductDto, SupplierQueryDto, UpdateSupplierDto } from './dto/supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: SupplierQueryDto) {
    const where: Prisma.SupplierWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { code: { contains: query.search, mode: 'insensitive' as const } },
              { contactPerson: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        orderBy: { name: 'asc' },
        ...skipTake(query.page, query.pageSize),
        include: { _count: { select: { products: true, purchaseOrders: true } } },
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        contactPerson: row.contactPerson,
        phone: row.phone,
        email: row.email,
        address: row.address,
        status: row.status,
        productCount: row._count.products,
        purchaseOrderCount: row._count.purchaseOrders,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findOptions() {
    return this.prisma.supplier.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }

  async findOne(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        products: {
          include: {
            product: { select: { id: true, sku: true, name: true, unitOfMeasure: true } },
            _count: { select: { priceHistory: true } },
          },
          orderBy: { product: { name: 'asc' } },
        },
      },
    });
    if (!supplier) throw new NotFoundException('Supplier tidak ditemukan');
    return {
      id: supplier.id,
      code: supplier.code,
      name: supplier.name,
      contactPerson: supplier.contactPerson,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      notes: supplier.notes,
      status: supplier.status,
      createdAt: supplier.createdAt,
      updatedAt: supplier.updatedAt,
      products: supplier.products.map((sp) => ({
        id: sp.id,
        productId: sp.productId,
        product: sp.product,
        supplierProductCode: sp.supplierProductCode,
        purchasePrice: toNumber(sp.purchasePrice),
        minOrderQuantity: toNumber(sp.minOrderQuantity),
        leadTimeDays: sp.leadTimeDays,
        isPreferred: sp.isPreferred,
        lastUpdatedAt: sp.lastUpdatedAt,
        priceHistoryCount: sp._count.priceHistory,
      })),
    };
  }

  async create(dto: CreateSupplierDto) {
    const created = await this.prisma.supplier.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        contactPerson: dto.contactPerson,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        notes: dto.notes,
        status: dto.status ?? 'ACTIVE',
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'Supplier', entityId: created.id, newValues: created });
    return this.findOne(created.id);
  }

  async update(id: string, dto: UpdateSupplierDto) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier tidak ditemukan');
    await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.code ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.contactPerson !== undefined ? { contactPerson: dto.contactPerson } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'Supplier', entityId: id, previousValues: existing, newValues: dto });
    return this.findOne(id);
  }

  async archive(id: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier tidak ditemukan');
    await this.prisma.supplier.update({ where: { id }, data: { status: 'INACTIVE' } });
    await this.audit.log({ action: 'ARCHIVE', entityType: 'Supplier', entityId: id, previousValues: existing });
    return { message: 'Supplier dinonaktifkan' };
  }

  async upsertProduct(supplierId: string, dto: SupplierProductDto, userId: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
    if (!supplier) throw new NotFoundException('Supplier tidak ditemukan');
    const product = await this.prisma.product.findUnique({ where: { id: dto.productId }, select: { id: true, sku: true } });
    if (!product) throw new NotFoundException('Produk tidak ditemukan');

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.supplierProduct.findUnique({
        where: { supplierId_productId: { supplierId, productId: dto.productId } },
      });
      const upserted = await tx.supplierProduct.upsert({
        where: { supplierId_productId: { supplierId, productId: dto.productId } },
        create: {
          supplierId,
          productId: dto.productId,
          supplierProductCode: dto.supplierProductCode,
          purchasePrice: dto.purchasePrice,
          minOrderQuantity: dto.minOrderQuantity ?? 1,
          leadTimeDays: dto.leadTimeDays ?? 7,
          isPreferred: dto.isPreferred ?? false,
        },
        update: {
          supplierProductCode: dto.supplierProductCode,
          purchasePrice: dto.purchasePrice,
          minOrderQuantity: dto.minOrderQuantity ?? 1,
          leadTimeDays: dto.leadTimeDays ?? 7,
          isPreferred: dto.isPreferred ?? false,
          lastUpdatedAt: new Date(),
        },
      });
      if (!existing || toNumber(existing.purchasePrice) !== dto.purchasePrice) {
        await tx.supplierPriceHistory.create({
          data: {
            supplierProductId: upserted.id,
            price: dto.purchasePrice,
            recordedById: userId,
          },
        });
      }
      return upserted;
    });
    await this.audit.log({
      action: 'UPDATE',
      entityType: 'SupplierProduct',
      entityId: result.id,
      previousValues: null,
      newValues: { supplierId, productId: dto.productId, price: dto.purchasePrice },
    });
    return {
      id: result.id,
      supplierId: result.supplierId,
      productId: result.productId,
      purchasePrice: toNumber(result.purchasePrice),
      leadTimeDays: result.leadTimeDays,
    };
  }

  async priceHistory(supplierId: string, productId: string) {
    const supplierProduct = await this.prisma.supplierProduct.findUnique({
      where: { supplierId_productId: { supplierId, productId } },
    });
    if (!supplierProduct) throw new NotFoundException('Produk supplier tidak ditemukan');
    const history = await this.prisma.supplierPriceHistory.findMany({
      where: { supplierProductId: supplierProduct.id },
      orderBy: { effectiveFrom: 'desc' },
      take: 200,
    });
    return history.map((entry) => ({
      id: entry.id,
      price: toNumber(entry.price),
      effectiveFrom: entry.effectiveFrom,
      createdAt: entry.createdAt,
    }));
  }

  async recordPrice(supplierId: string, productId: string, dto: PriceHistoryDto, userId: string) {
    const supplierProduct = await this.prisma.supplierProduct.findUnique({
      where: { supplierId_productId: { supplierId, productId } },
    });
    if (!supplierProduct) throw new NotFoundException('Produk supplier tidak ditemukan');
    const created = await this.prisma.$transaction(async (tx) => {
      const history = await tx.supplierPriceHistory.create({
        data: {
          supplierProductId: supplierProduct.id,
          price: dto.price,
          effectiveFrom: parseOptionalDate(dto.effectiveFrom) ?? new Date(),
          recordedById: userId,
        },
      });
      await tx.supplierProduct.update({
        where: { id: supplierProduct.id },
        data: { purchasePrice: dto.price, lastUpdatedAt: new Date() },
      });
      return history;
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'SupplierPriceHistory', entityId: created.id, newValues: { price: dto.price } });
    return { id: created.id, price: toNumber(created.price), effectiveFrom: created.effectiveFrom };
  }

  async compare(productId: string) {
    const rows = await this.prisma.supplierProduct.findMany({
      where: { productId, supplier: { status: 'ACTIVE' } },
      orderBy: { purchasePrice: 'asc' },
      include: {
        supplier: { select: { id: true, code: true, name: true } },
        product: { select: { id: true, sku: true, name: true, unitOfMeasure: true } },
      },
    });
    if (!rows.length) {
      const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { sku: true, name: true } });
      if (!product) throw new NotFoundException('Produk tidak ditemukan');
      return { productId, sku: product.sku, name: product.name, suppliers: [] };
    }
    return {
      productId,
      sku: rows[0]!.product.sku,
      name: rows[0]!.product.name,
      unitOfMeasure: rows[0]!.product.unitOfMeasure,
      suppliers: rows.map((row) => ({
        supplierId: row.supplierId,
        supplierCode: row.supplier.code,
        supplierName: row.supplier.name,
        supplierProductCode: row.supplierProductCode,
        purchasePrice: toNumber(row.purchasePrice),
        minOrderQuantity: toNumber(row.minOrderQuantity),
        leadTimeDays: row.leadTimeDays,
        isPreferred: row.isPreferred,
        lastUpdatedAt: row.lastUpdatedAt,
      })),
    };
  }

  async findForExport() {
    const rows = await this.prisma.supplier.findMany({
      orderBy: { code: 'asc' },
      include: { _count: { select: { products: true } } },
      take: 10_000,
    });
    return rows.map((row) => ({
      code: row.code,
      name: row.name,
      contactPerson: row.contactPerson ?? '',
      phone: row.phone ?? '',
      email: row.email ?? '',
      address: row.address ?? '',
      status: row.status,
      productCount: row._count.products,
    }));
  }
}
