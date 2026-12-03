import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { buildPaginationMeta, skipTake } from '@/common/dto/pagination.dto';
import { endOfDay, parseOptionalDate, startOfDay } from '@/common/utils';
import type { AuthenticatedUser } from '@/common/interfaces/authenticated-user';
import type { AuditLogQueryDto } from './dto/audit-log.dto';

@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: AuditLogQueryDto, user: AuthenticatedUser) {
    const from = parseOptionalDate(query.from);
    const to = parseOptionalDate(query.to);
    const privileged = user.role === 'SUPER_ADMIN' || user.role === 'PURCHASING_MANAGER';
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: { contains: query.entityType, mode: 'insensitive' as const } } : {}),
      ...(privileged && query.userId ? { userId: query.userId } : !privileged ? { userId: user.id } : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { gte: startOfDay(from) } : {}), ...(to ? { lte: endOfDay(to) } : {}) } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { description: { contains: query.search, mode: 'insensitive' as const } },
              { entityType: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: query.sortOrder === 'asc' ? 'asc' : 'desc' },
        ...skipTake(query.page, query.pageSize),
        include: { user: { select: { fullName: true, email: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        previousValues: row.previousValues,
        newValues: row.newValues,
        description: row.description,
        user: row.user ? { fullName: row.user.fullName, email: row.user.email } : null,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt,
      })),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }
}
