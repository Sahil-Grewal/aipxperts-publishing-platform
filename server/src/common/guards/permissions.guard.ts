import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '../constants/permissions.js';
import { REQUIRED_PERMISSIONS } from '../decorators/auth.decorators.js';
import type { AppRequest } from '../types/request-context.js';

/** Global guard 3/3. Backend permission enforcement (PDF AUTH-6). */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(REQUIRED_PERMISSIONS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;
    const ctx = context.switchToHttp().getRequest<AppRequest>().ctx;
    const missing = required.filter((p) => !ctx?.permissions.includes(p));
    if (missing.length) throw new ForbiddenException('Insufficient permissions');
    return true;
  }
}
