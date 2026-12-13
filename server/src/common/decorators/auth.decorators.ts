import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Permission } from '../constants/permissions.js';
import type { AppRequest, AuthUser, RequestContext } from '../types/request-context.js';

export const IS_PUBLIC = 'auth:isPublic';
export const SUPER_ADMIN_ONLY = 'auth:superAdminOnly';
export const TENANT_SCOPED = 'auth:tenantScoped';
export const REQUIRED_PERMISSIONS = 'auth:permissions';

/** Skips authentication (login, logout, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Platform route: only Super Admin. */
export const SuperAdminOnly = () => SetMetadata(SUPER_ADMIN_ONLY, true);

/** Tenant-scoped route: the backend derives and validates the active tenant. */
export const TenantScoped = () => SetMetadata(TENANT_SCOPED, true);

/** Every listed permission is required in the active tenant. Implies @TenantScoped. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

export const Ctx = createParamDecorator((_: unknown, context: ExecutionContext): RequestContext => {
  const ctx = context.switchToHttp().getRequest<AppRequest>().ctx;
  if (!ctx) throw new Error('@Ctx() used on a route without @TenantScoped()');
  return ctx;
});

export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): AuthUser => {
  const user = context.switchToHttp().getRequest<AppRequest>().user;
  if (!user) throw new Error('@CurrentUser() used on a public route');
  return user;
});
