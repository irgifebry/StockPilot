import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { resolveBranchScope } from '@/common/guards/roles.guard';
import { toNumber, round } from '@/common/utils';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { AssignUsersDto, BranchQueryDto, CreateBranchDto, UpdateBranchDto } from './dto/branch.dto';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: BranchQueryDto, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    const where: Prisma.BranchWhereInput = {
      ...(scope !== null ? { id: { in: scope } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { code: { contains: query.search, mode: 'insensitive' as const } },
              { city: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const sortBy = query.sortBy && ['code', 'name', 'city', 'createdAt'].includes(query.sortBy) ? query.sortBy : 'code';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({
        where,
        orderBy: { [sortBy]: query.sortOrder ?? 'asc' },
        ...skipTake(query.page, query.pageSize),
        include: {
          _count: { select: { users: true, inventories: true } },
        },
      }),
      this.prisma.branch.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        address: row.address,
        city: row.city,
        phone: row.phone,
        email: row.email,
        managerName: row.managerName,
        status: row.status,
        userCount: row._count.users,
        productCount: row._count.inventories,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async options(user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    return this.prisma.branch.findMany({
      where: { status: 'ACTIVE', ...(scope !== null ? { id: { in: scope } } : {}) },
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true, city: true },
    });
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const scope = resolveBranchScope(user);
    if (scope !== null && !scope.includes(id)) throw new ForbiddenException('Anda tidak memiliki akses ke cabang ini');
    const branch = await this.prisma.branch.findUnique({
      where: { id },
      include: {
        users: {
          include: { user: { select: { id: true, fullName: true, email: true, isActive: true, role: { select: { name: true } } } } },
          orderBy: [{ isPrimary: 'desc' }, { user: { fullName: 'asc' } }],
        },
        inventories: { select: { quantity: true, averageCost: true } },
      },
    });
    if (!branch) throw new NotFoundException('Cabang tidak ditemukan');
    const totalValue = round(
      branch.inventories.reduce((sum, item) => sum + toNumber(item.quantity) * toNumber(item.averageCost), 0),
      2,
    );
    return {
      id: branch.id,
      code: branch.code,
      name: branch.name,
      address: branch.address,
      city: branch.city,
      phone: branch.phone,
      email: branch.email,
      managerName: branch.managerName,
      status: branch.status,
      createdAt: branch.createdAt,
      updatedAt: branch.updatedAt,
      productCount: branch.inventories.length,
      totalValue,
      users: branch.users.map((link) => ({
        userId: link.userId,
        fullName: link.user.fullName,
        email: link.user.email,
        role: link.user.role.name,
        isActive: link.user.isActive,
        isPrimary: link.isPrimary,
      })),
    };
  }

  async create(dto: CreateBranchDto) {
    const created = await this.prisma.branch.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        address: dto.address,
        city: dto.city,
        phone: dto.phone,
        email: dto.email,
        managerName: dto.managerName,
        status: dto.status ?? 'ACTIVE',
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'Branch', entityId: created.id, newValues: created });
    return created;
  }

  async update(id: string, dto: UpdateBranchDto) {
    const existing = await this.prisma.branch.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Cabang tidak ditemukan');
    const updated = await this.prisma.branch.update({
      where: { id },
      data: {
        ...(dto.code ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(dto.city !== undefined ? { city: dto.city } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.managerName !== undefined ? { managerName: dto.managerName } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
    });
    await this.audit.log({ action: 'UPDATE', entityType: 'Branch', entityId: id, previousValues: existing, newValues: updated });
    return updated;
  }

  async archive(id: string) {
    const existing = await this.prisma.branch.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Cabang tidak ditemukan');
    const updated = await this.prisma.branch.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await this.audit.log({ action: 'ARCHIVE', entityType: 'Branch', entityId: id, previousValues: existing, newValues: updated });
    return { message: 'Cabang diarsipkan' };
  }

  async assignUsers(id: string, dto: AssignUsersDto) {
    const branch = await this.prisma.branch.findUnique({ where: { id }, select: { id: true } });
    if (!branch) throw new NotFoundException('Cabang tidak ditemukan');
    const users = await this.prisma.user.findMany({ where: { id: { in: dto.userIds } }, select: { id: true } });
    if (users.length !== dto.userIds.length) throw new NotFoundException('Sebagian pengguna tidak ditemukan');
    if (dto.primaryUserId && !dto.userIds.includes(dto.primaryUserId)) {
      throw new ForbiddenException('Manager utama harus termasuk dalam daftar pengguna cabang');
    }
    await this.prisma.$transaction([
      this.prisma.userBranch.deleteMany({ where: { branchId: id } }),
      this.prisma.userBranch.createMany({
        data: dto.userIds.map((userId) => ({
          userId,
          branchId: id,
          isPrimary: userId === dto.primaryUserId,
        })),
      }),
    ]);
    await this.audit.log({
      action: 'UPDATE',
      entityType: 'BranchUsers',
      entityId: id,
      newValues: { userIds: dto.userIds, primaryUserId: dto.primaryUserId },
    });
    return { message: 'Penugasan pengguna berhasil diperbarui', userIds: dto.userIds };
  }
}
