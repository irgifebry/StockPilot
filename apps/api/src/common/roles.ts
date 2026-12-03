import type { RoleName } from '@prisma/client';

export const ALL_ROLES: RoleName[] = [
  'SUPER_ADMIN',
  'PURCHASING_MANAGER',
  'BRANCH_MANAGER',
  'WAREHOUSE_STAFF',
  'VIEWER',
];

export const ADMIN_ROLES: RoleName[] = ['SUPER_ADMIN'];
export const PURCHASING_ROLES: RoleName[] = ['SUPER_ADMIN', 'PURCHASING_MANAGER'];
export const MANAGER_ROLES: RoleName[] = ['SUPER_ADMIN', 'PURCHASING_MANAGER', 'BRANCH_MANAGER'];
export const INVENTORY_WRITE_ROLES: RoleName[] = [
  'SUPER_ADMIN',
  'PURCHASING_MANAGER',
  'BRANCH_MANAGER',
  'WAREHOUSE_STAFF',
];
