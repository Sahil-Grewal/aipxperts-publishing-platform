import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { TenantsService } from '../../tenants/tenants.service.js';
import { allPermissions, resolveTenantPermissions } from '../constants/permissions.js';
import { REQUIRED_PERMISSIONS, SUPER_ADMIN_ONLY, TENANT_SCOPED } from '../decorators/auth.decorators.js';
import type { AppRequest } from '../types/request-context.js';

export const TENANT_HEADER = 'x-tenant-id';

/**
 * Global guard 2/3. Enforces @SuperAdminOnly and builds the RequestContext for
 * tenant-scoped routes. The tenant is derived by the backend (PDF AUTH-4, BR-2):
 * - tenant users: always their own tenant; a different X-Tenant-Id → 403;
 * - Super Admin: must select a tenant via X-Tenant-Id, which must exist.
 * Tenant ids in params, query or body are never read.
 */
@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenants: TenantsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const req = context.switchToHttp().getRequest<AppRequest>();
    const user = req.user;

    if (this.reflector.getAllAndOverride<boolean>(SUPER_ADMIN_ONLY, targets)) {
      if (!user?.isSuperAdmin) throw new ForbiddenException('Super Admin only');
    }

    const tenantScoped =
      this.reflector.getAllAndOverride<boolean>(TENANT_SCOPED, targets) ||
      (this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS, targets)?.length ?? 0) > 0;
    if (!tenantScoped) return true;
    if (!user) throw new ForbiddenException();

    const rawHeader = req.headers[TENANT_HEADER];
    const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (user.isSuperAdmin) {
      if (!header) throw new BadRequestException('Tenant selection required (X-Tenant-Id)');
      if (!Types.ObjectId.isValid(header)) throw new BadRequestException('Invalid X-Tenant-Id');
      const tenant = await this.tenants.findById(new Types.ObjectId(header));
      if (!tenant) throw new NotFoundException('Tenant not found');
      req.ctx = {
        user,
        tenantId: tenant._id,
        role: null,
        permissions: allPermissions(),
        isSuperAdmin: true,
      };
      return true;
    }

    if (!user.tenantId || !user.role) throw new ForbiddenException('No tenant membership');
    if (header && header !== user.tenantId) {
      throw new ForbiddenException('Tenant switching is not allowed');
    }
    const tenant = await this.tenants.findById(new Types.ObjectId(user.tenantId));
    if (!tenant) throw new ForbiddenException('Tenant not available');
    req.ctx = {
      user,
      tenantId: tenant._id,
      role: user.role,
      permissions: resolveTenantPermissions(tenant.rolePermissions, user.role),
      isSuperAdmin: false,
    };
    return true;
  }
}
