import { Injectable, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { allPermissions, resolveTenantPermissions, type Permission } from '../common/constants/permissions.js';
import type { AuthUser } from '../common/types/request-context.js';
import { TenantsService } from '../tenants/tenants.service.js';
import type { UserResponse } from '../users/user-response.js';
import { BCRYPT_COST, UsersService } from '../users/users.service.js';
import { TokenService } from './token.service.js';

// Compared against when the email is unknown, so response timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

export interface SessionResponse {
  user: Omit<UserResponse, 'createdAt'>;
  tenant: { id: string; name: string; slug: string } | null;
  /** Effective permissions; for a Super Admin, those held inside any selected tenant. */
  permissions: Permission[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly tenants: TenantsService,
    private readonly tokens: TokenService,
  ) {}

  async login(email: string, password: string): Promise<{ token: string; userId: string }> {
    const user = await this.users.findByEmailWithPassword(email);
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) throw new UnauthorizedException('Invalid email or password');
    const token = await this.tokens.sign({ sub: String(user._id), tv: user.tokenVersion });
    return { token, userId: String(user._id) };
  }

  async logout(token: string | undefined): Promise<void> {
    const result = await this.tokens.verify(token);
    if (result.ok) await this.users.bumpTokenVersion(result.payload.sub, result.payload.tv);
  }

  async session(user: AuthUser): Promise<SessionResponse> {
    const userResponse = {
      id: user.id,
      email: user.email,
      name: user.name,
      isSuperAdmin: user.isSuperAdmin,
      tenantId: user.tenantId,
      role: user.role,
    };
    if (user.isSuperAdmin || !user.tenantId || !user.role) {
      return { user: userResponse, tenant: null, permissions: user.isSuperAdmin ? allPermissions() : [] };
    }
    const tenant = await this.tenants.findById(new Types.ObjectId(user.tenantId));
    if (!tenant) throw new UnauthorizedException('Tenant not available');
    return {
      user: userResponse,
      tenant: { id: String(tenant._id), name: tenant.name, slug: tenant.slug },
      permissions: resolveTenantPermissions(tenant.rolePermissions, user.role),
    };
  }

  async sessionForUserId(userId: string): Promise<SessionResponse> {
    const user = await this.users.findAuthUser(userId);
    if (!user) throw new UnauthorizedException();
    return this.session(user);
  }
}

