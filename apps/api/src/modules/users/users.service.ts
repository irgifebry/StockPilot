import { Injectable, NotFoundException } from '@nestjs/common';
import { Algorithm, hash as argonHash } from '@node-rs/argon2';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit-logs/audit.service';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { resolveBranchScope } from '@/common/guards/roles.guard';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { CreateUserDto, UpdateUserDto, UserQueryDto } from './dto/user.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: UserQueryDto, viewer: AuthenticatedUser) {
    const scope = resolveBranchScope(viewer);
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: { name: query.role } } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.branchId ? { branches: { some: { branchId: query.branchId } } } : {}),
      ...(scope !== null ? { branches: { some: { branchId: { in: scope } } } } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { fullName: 'asc' },
        ...skipTake(query.page, query.pageSize),
        include: {
          role: { select: { name: true } },
          branches: { include: { branch: { select: { id: true, code: true, name: true } } } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: rows.map((row) => this.toDto(row)),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  async findOptions() {
    const rows = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
      take: 1000,
    });
    return rows.map((row) => ({ id: row.id, fullName: row.fullName, email: row.email, role: row.role.name }));
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        role: { select: { name: true } },
        branches: { include: { branch: { select: { id: true, code: true, name: true } } } },
      },
    });
    if (!user) throw new NotFoundException('Pengguna tidak ditemukan');
    return this.toDto(user);
  }

  async create(dto: CreateUserDto) {
    const role = await this.prisma.role.findUnique({ where: { name: dto.roleName } });
    if (!role) throw new NotFoundException('Peran tidak ditemukan');
    if (dto.branchIds?.length) {
      const count = await this.prisma.branch.count({ where: { id: { in: dto.branchIds } } });
      if (count !== dto.branchIds.length) throw new NotFoundException('Sebagian cabang tidak ditemukan');
    }
    const passwordHash = await argonHash(dto.password, {
      algorithm: Algorithm.Argon2id,
      memoryCost: 19_456,
      timeCost: 3,
      parallelism: 1,
    });
    const created = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase().trim(),
        passwordHash,
        fullName: dto.fullName.trim(),
        phone: dto.phone,
        roleId: role.id,
        branches: {
          create: (dto.branchIds ?? []).map((branchId) => ({ branchId })),
        },
      },
      include: {
        role: { select: { name: true } },
        branches: { include: { branch: { select: { id: true, code: true, name: true } } } },
      },
    });
    await this.audit.log({ action: 'CREATE', entityType: 'User', entityId: created.id, newValues: { email: created.email, role: dto.roleName } });
    return this.toDto(created);
  }

  async update(id: string, dto: UpdateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Pengguna tidak ditemukan');
    const role = dto.roleName ? await this.prisma.role.findUnique({ where: { name: dto.roleName } }) : null;
    if (dto.roleName && !role) throw new NotFoundException('Peran tidak ditemukan');

    const passwordHash = dto.password
      ? await argonHash(dto.password, { algorithm: Algorithm.Argon2id, memoryCost: 19_456, timeCost: 3, parallelism: 1 })
      : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...(dto.email ? { email: dto.email.toLowerCase().trim() } : {}),
          ...(dto.fullName ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(role ? { roleId: role.id } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(passwordHash ? { passwordHash, passwordChangedAt: new Date() } : {}),
        },
      });
      if (dto.branchIds) {
        await tx.userBranch.deleteMany({ where: { userId: id } });
        if (dto.branchIds.length) {
          await tx.userBranch.createMany({
            data: dto.branchIds.map((branchId) => ({ userId: id, branchId })),
          });
        }
      }
      if (passwordHash) {
        await tx.refreshToken.updateMany({ where: { userId: id }, data: { revokedAt: new Date() } });
      }
      return user;
    });

    const final = await this.findOne(id);
    await this.audit.log({ action: 'UPDATE', entityType: 'User', entityId: id, previousValues: { email: existing.email, roleId: existing.roleId, isActive: existing.isActive }, newValues: { email: final.email, role: final.role, isActive: final.isActive, branchIds: final.branchIds } });
    return final;
  }

  async deactivate(id: string) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Pengguna tidak ditemukan');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { isActive: false } }),
      this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ action: 'UPDATE', entityType: 'User', entityId: id, previousValues: { isActive: true }, newValues: { isActive: false } });
    return { message: 'Pengguna dinonaktifkan' };
  }

  private toDto(user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    isActive: boolean;
    lastLoginAt: Date | null;
    role: { name: string };
    branches: Array<{ branch: { id: string; code: string; name: string }; isPrimary: boolean }>;
  }) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      role: user.role.name,
      branches: user.branches.map((b) => ({ ...b.branch, isPrimary: b.isPrimary })),
      branchIds: user.branches.map((b) => b.branch.id),
    };
  }
}
