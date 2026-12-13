import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import { Ctx, CurrentUser, RequirePermissions, SuperAdminOnly, TenantScoped } from '../common/decorators/auth.decorators.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import type { AuthUser, RequestContext } from '../common/types/request-context.js';
import { CreateTenantDto, RenameTenantDto, UpdateRolePermissionsDto, UpdateTenantSettingsDto } from './dto/tenant.dto.js';
import { TenantsService } from './tenants.service.js';

/** Platform-level tenant management (PDF §3 Super Admin). */
@ApiTags('tenants (platform)')
@ApiCookieAuth()
@Controller('tenants')
@SuperAdminOnly()
export class PlatformTenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  list() {
    return this.tenants.list();
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTenantDto) {
    return this.tenants.create(user, dto);
  }

  @Patch(':id')
  rename(@CurrentUser() user: AuthUser, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: RenameTenantDto) {
    return this.tenants.rename(user, id, dto);
  }
}

/** The active tenant, derived by TenantContextGuard. */
@ApiTags('tenant (current)')
@ApiCookieAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Super Admin only: selected tenant' })
@Controller()
@TenantScoped()
export class CurrentTenantController {
  constructor(private readonly tenants: TenantsService) {}

  @Get('tenant')
  current(@Ctx() ctx: RequestContext) {
    return this.tenants.getById(ctx.tenantId);
  }

  @Patch('tenant/settings')
  @RequirePermissions('settings.manage')
  updateSettings(@Ctx() ctx: RequestContext, @Body() dto: UpdateTenantSettingsDto) {
    return this.tenants.updateSettings(ctx, dto);
  }

  @Get('roles')
  @RequirePermissions('roles.manage')
  roles(@Ctx() ctx: RequestContext) {
    return this.tenants.getRolePermissions(ctx.tenantId);
  }

  @Put('roles/:role/permissions')
  @RequirePermissions('roles.manage')
  updateRolePermissions(@Ctx() ctx: RequestContext, @Param('role') role: string, @Body() dto: UpdateRolePermissionsDto) {
    return this.tenants.updateRolePermissions(ctx, role, dto.permissions);
  }
}
