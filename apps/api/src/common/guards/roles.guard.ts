import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleName } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { AuthenticatedUser, RequestWithUser } from '../interfaces/authenticated-user';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RoleName[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (!user) throw new ForbiddenException('Akses ditolak: Autentikasi diperlukan');
    if (!required.includes(user.role)) {
      throw new ForbiddenException(`Akses ditolak: peran ${user.role} tidak diizinkan`);
    }
    return true;
  }
}

/** Branch scope resolver. null berarti akses ke semua cabang. */
export function resolveBranchScope(user: AuthenticatedUser): string[] | null {
  if (user.role === 'SUPER_ADMIN') return null;
  if (user.role === 'PURCHASING_MANAGER' && user.branchIds.length === 0) return null;
  return user.branchIds;
}

export function assertBranchAccess(user: AuthenticatedUser, branchId: string): void {
  const scope = resolveBranchScope(user);
  if (scope !== null && !scope.includes(branchId)) {
    throw new ForbiddenException('Anda tidak memiliki akses ke cabang ini');
  }
}

export type { AuthenticatedUser };
