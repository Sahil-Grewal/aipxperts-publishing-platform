import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Ctx, RequirePermissions } from '../common/decorators/auth.decorators.js';
import type { RequestContext } from '../common/types/request-context.js';
import { AuditService } from './audit.service.js';

export class AuditQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit = 20;

  @IsOptional() @IsString() @MaxLength(60)
  action?: string;
}

@ApiTags('audit')
@ApiCookieAuth()
@Controller('audit-logs')
@RequirePermissions('audit.read')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Query() query: AuditQueryDto) {
    return this.audit.list(ctx.tenantId, query.page, query.limit, query.action);
  }
}
