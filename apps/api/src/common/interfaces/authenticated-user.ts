import type { RoleName } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleName;
  branchIds: string[];
}

export interface RequestWithUser {
  user: AuthenticatedUser;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string>;
}
