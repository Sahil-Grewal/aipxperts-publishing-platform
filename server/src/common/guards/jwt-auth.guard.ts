import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_COOKIE } from '../../auth/auth-cookie.js';
import { TokenService } from '../../auth/token.service.js';
import { UsersService } from '../../users/users.service.js';
import { IS_PUBLIC } from '../decorators/auth.decorators.js';
import type { AppRequest } from '../types/request-context.js';

/**
 * Global guard 1/3. Reads the JWT from the httpOnly cookie, verifies it, and
 * reloads the user from the database on every request (tokenVersion check).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AppRequest>();
    const result = await this.tokens.verify(req.cookies?.[AUTH_COOKIE]);
    if (!result.ok) {
      throw new UnauthorizedException(result.reason === 'expired' ? 'Session expired' : 'Not authenticated');
    }

    const user = await this.users.findAuthUser(result.payload.sub);
    if (!user || user.tokenVersion !== result.payload.tv) {
      throw new UnauthorizedException('Session is no longer valid');
    }
    req.user = user;
    return true;
  }
}
