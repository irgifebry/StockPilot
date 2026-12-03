import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Product } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { toNumber, round } from '@/common/utils';
import type { CreateProductDto, ProductQueryDto, UpdateProductDto } from './dto/product.dto';

const SORTABLE = new Set(['sku', 'name', 'brand', 'averageCost', 'sellingPrice', 'createdAt', 'updatedAt']);

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: ProductQueryDto) {
    const where: Prisma.ProductWhereInput = {
      ...(query.status ? { status: query.status } : { status: 'ACTIVE' as const }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.brand ? { brand: { equals: query.brand, mode: 'insensitive' as const } } : {}),
      ...(query.search
        ? {
            OR: [
              { sku: { contains: query.search, mode: 'insensitive' as const } },
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { barcode: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(query.branchId ? { inventories: { some: { branchId: query.branchId } } } : {}),
    };
    const sortBy = query.sortBy && SORTABLE.has(query.sortBy) ? query.sortBy : 'name';
    const orderBy = { [sortBy]: query.sortOrder ?? 'asc' } as Prisma.ProductOrderByWithRelationInput;

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy,
        ...skipTake(query.page, query.pageSize),
        include: {
          category: { select: { id: true, code: true, name: true } },
          inventories: { select: { quantity: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        ...this.toBase(row),
        totalStock: round(row.inventories.reduce((sum, b) => sum + toNumber(b.quantity), 0)),
      })),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findForExport(query: ProductQueryDto) {
    const where: Prisma.ProductWhereInput = query.search
      ? {
          OR: [
            { sku: { contains: query.search, mode: 'insensitive' as const } },
            { name: { contains: query.search, mode: 'insensitive' as const } },
          ],
        }
      : {};
    const rows = await this.prisma.product.findMany({
      where,
      orderBy: { sku: 'asc' },
      take: 10_000,
      include: { category: { select: { code: true, name: true } } },
    });
    return rows.map((row) => ({
      sku: row.sku,
      name: row.name,
      barcode: row.barcode ?? '',
      brand: row.brand ?? '',
      categoryCode: row.category.code,
      categoryName: row.category.name,
      unitOfMeasure: row.unitOfMeasure,
      averageCost: toNumber(row.averageCost),
      sellingPrice: toNumber(row.sellingPrice),
      minStock: toNumber(row.minStock),
      targetStock: toNumber(row.targetStock),
      status: row.status,
    }));
  }

  async findOptions() {
    const rows = await this.prisma.product.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: { id: true, sku: true, name: true, unitOfMeasure: true, categoryId: true, averageCost: true },
      take: 2000,
    });
    return rows.map((row) => ({ ...row, averageCost: toNumber(row.averageCost) }));
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, code: true, name: true } },
        inventories: {
          include: { branch: { select: { id: true, code: true, name: true } } },
          orderBy: { branch: { name: 'asc' } },
        },
        supplierProducts: {
          include: { supplier: { select: { id: true, code: true, name: true } } },
          orderBy: { purchasePrice: 'asc' },
        },
        reorderPolicies: {
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
        _count: { select: { movements: true } },
      },
    });
    if (!product) throw new NotFoundException('Produk tidak ditemukan');
    return {
      ...this.toBase(product),
      category: product.category,
      balances: product.inventories.map((balance) => ({
        branchId: balance.branchId,
        branchCode: balance.branch.code,
        branchName: balance.branch.name,
        quantity: toNumber(balance.quantity),
        available: round(toNumber(balance.quantity) - toNumber(balance.reservedQuantity)),
        averageCost: toNumber(balance.averageCost),
        value: round(toNumber(balance.quantity) * toNumber(balance.averageCost), 2),
        lastMovementAt: balance.lastMovementAt,
      })),
      suppliers: product.supplierProducts.map((sp) => ({
        supplierId: sp.supplierId,
        supplierName: sp.supplier.name,
        supplierCode: sp.supplier.code,
        supplierProductCode: sp.supplierProductCode,
        purchasePrice: toNumber(sp.purchasePrice),
        minOrderQuantity: toNumber(sp.minOrderQuantity),
        leadTimeDays: sp.leadTimeDays,
        isPreferred: sp.isPreferred,
      })),
      policies: product.reorderPolicies.map((policy) => ({
        branchId: policy.branchId,
        branchName: policy.branch.name,
        safetyStock: toNumber(policy.safetyStock),
        targetStock: toNumber(policy.targetStock),
        leadTimeDays: policy.leadTimeDays,
      })),
      movementCount: product._count.movements,
    };
  }

  async create(dto: CreateProductDto) {
    const category = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
    if (!category) throw new NotFoundException('Kategori tidak ditemukan');

    const created = await this.prisma.product.create({
      data: {
        sku: dto.sku.trim().toUpperCase(),
        name: dto.name.trim(),
        barcode: dto.barcode,
        brand: dto.brand,
        categoryId: dto.categoryId,
        unitOfMeasure: dto.unitOfMeasure ?? 'pcs',
        description: dto.description,
        averageCost: dto.averageCost ?? 0,
        sellingPrice: dto.sellingPrice,
        minStock: dto.minStock ?? 0,
        targetStock: dto.targetStock ?? 0,
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'Product', entityId: created.id, newValues: created });
    return this.toBase(created);
  }

  async update(id: string, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Produk tidak ditemukan');
    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
      if (!category) throw new NotFoundException('Kategori tidak ditemukan');
    }
    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...(dto.sku ? { sku: dto.sku.trim().toUpperCase() } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.barcode !== undefined ? { barcode: dto.barcode } : {}),
        ...(dto.brand !== undefined ? { brand: dto.brand } : {}),
        ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
        ...(dto.unitOfMeasure ? { unitOfMeasure: dto.unitOfMeasure } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.averageCost !== undefined ? { averageCost: dto.averageCost } : {}),
        ...(dto.sellingPrice !== undefined ? { sellingPrice: dto.sellingPrice } : {}),
        ...(dto.minStock !== undefined ? { minStock: dto.minStock } : {}),
        ...(dto.targetStock !== undefined ? { targetStock: dto.targetStock } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'Product', entityId: id, previousValues: existing, newValues: updated });
    return this.toBase(updated);
  }

  /** Products are archived, never hard-deleted once they have ledger entries. */
  async archive(id: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Produk tidak ditemukan');
    if (existing.status === 'ARCHIVED') return { message: 'Produk sudah diarsipkan' };
    const updated = await this.prisma.product.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
    await this.audit.log({ action: 'ARCHIVE', entityType: 'Product', entityId: id, previousValues: existing, newValues: updated });
    return { message: 'Produk berhasil diarsipkan' };
  }

  private toBase(product: Product) {
    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      barcode: product.barcode,
      brand: product.brand,
      categoryId: product.categoryId,
      unitOfMeasure: product.unitOfMeasure,
      description: product.description,
      averageCost: toNumber(product.averageCost),
      sellingPrice: toNumber(product.sellingPrice),
      minStock: toNumber(product.minStock),
      targetStock: toNumber(product.targetStock),
      status: product.status,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}
