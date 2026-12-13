import type { Request } from 'express';
import type { Types } from 'mongoose';
import type { Permission } from '../constants/permissions.js';
import type { TenantRole } from '../constants/roles.js';

/** The authenticated user as loaded from the database on every request. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  tenantId: string | null;
  role: TenantRole | null;
  tokenVersion: number;
}

/** Tenant context derived and validated by the backend (architecture §4). */
export interface RequestContext {
  user: AuthUser;
  tenantId: Types.ObjectId;
  /** The user's tenant role, or null for a Super Admin acting in a selected tenant. */
  role: TenantRole | null;
  permissions: Permission[];
  isSuperAdmin: boolean;
}

export interface AppRequest extends Request {
  user?: AuthUser;
  ctx?: RequestContext;
}
