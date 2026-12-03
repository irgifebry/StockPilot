import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { DomainException } from '@/common/domain.exception';
import type { CategoryQueryDto, CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: CategoryQueryDto) {
    const where = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' as const } },
            { code: { contains: query.search, mode: 'insensitive' as const } },
          ],
        }
      : {};
    const orderBy = { [query.sortBy ?? 'name']: query.sortOrder ?? 'asc' } as never;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.category.findMany({
        where,
        orderBy,
        ...skipTake(query.page, query.pageSize),
        include: { _count: { select: { products: true } } },
      }),
      this.prisma.category.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(total, query.page, query.pageSize) };
  }

  async findAllOptions() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (!category) throw new NotFoundException('Kategori tidak ditemukan');
    return category;
  }

  async create(dto: CreateCategoryDto) {
    const created = await this.prisma.category.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        description: dto.description,
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'Category', entityId: created.id, newValues: created });
    return created;
  }

  async update(id: string, dto: UpdateCategoryDto) {
    const existing = await this.findOne(id);
    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.code ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
      },
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'Category', entityId: id, previousValues: existing, newValues: updated });
    return updated;
  }

  async remove(id: string) {
    const category = await this.findOne(id);
    if (category._count.products > 0) {
      throw new DomainException('Kategori masih memiliki produk. Pindahkan produk terlebih dahulu.', 'CATEGORY_IN_USE');
    }
    await this.prisma.category.delete({ where: { id } });
    await this.audit.log({ action: 'DELETE', entityType: 'Category', entityId: id, previousValues: category });
    return { message: 'Kategori dihapus' };
  }
}
