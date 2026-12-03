import { Injectable } from '@nestjs/common';
import type { AuditAction, Prisma } from '@prisma/client';
import { currentContext } from '@/common/context/request-context';
import { PrismaService } from '@/database/prisma.service';

export interface AuditEntry {
  action: AuditAction;
  entityType: string;
  entityId?: string;
  previousValues?: unknown;
  newValues?: unknown;
  description?: string;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry): Promise<void> {
    const context = currentContext();
    await this.prisma.auditLog.create({
      data: {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        previousValues: entry.previousValues as Prisma.InputJsonValue | undefined,
        newValues: entry.newValues as Prisma.InputJsonValue | undefined,
        description: entry.description,
        userId: entry.userId ?? context.userId,
        ipAddress: entry.ipAddress ?? context.ip,
        userAgent: entry.userAgent ?? context.userAgent,
      },
    });
  }

  /** Fire-and-forget logging for non-critical events; errors never break the operation. */
  logAsync(entry: AuditEntry): void {
    void this.log(entry).catch(() => undefined);
  }
}
