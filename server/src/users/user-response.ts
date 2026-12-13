import type { Types } from 'mongoose';
import type { TenantRole } from '../common/constants/roles.js';

export interface UserResponse {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  tenantId: string | null;
  role: TenantRole | null;
  createdAt?: Date;
}

/** Explicit mapping: never leaks passwordHash or tokenVersion. */
export function toUserResponse(user: {
  _id: Types.ObjectId;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  tenantId: Types.ObjectId | null;
  role: TenantRole | null;
  createdAt?: Date;
}): UserResponse {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    isSuperAdmin: user.isSuperAdmin,
    tenantId: user.tenantId ? String(user.tenantId) : null,
    role: user.role,
    createdAt: user.createdAt,
  };
}
