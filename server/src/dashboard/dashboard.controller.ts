import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PLATFORM_LANGUAGES } from '../common/constants/languages.js';
import { Ctx, RequirePermissions, TenantScoped } from '../common/decorators/auth.decorators.js';
import type { RequestContext } from '../common/types/request-context.js';
import { DashboardService } from './dashboard.service.js';

export class DashboardQueryDto {
  @IsOptional() @IsIn(PLATFORM_LANGUAGES)
  language?: string;
}

@ApiTags('dashboard')
@ApiCookieAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Super Admin only: selected tenant' })
@Controller('dashboard')
@TenantScoped()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('stats')
  @RequirePermissions('dashboard.read')
  stats(@Ctx() ctx: RequestContext, @Query() query: DashboardQueryDto) {
    return this.dashboard.stats(ctx, query.language);
  }
}
