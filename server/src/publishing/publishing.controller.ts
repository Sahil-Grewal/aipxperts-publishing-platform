import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { Ctx, RequirePermissions, TenantScoped } from '../common/decorators/auth.decorators.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import type { RequestContext } from '../common/types/request-context.js';
import { HistoryQueryDto, PublishDto, ScheduleDto, ScheduleListQueryDto } from './dto/publish.dto.js';
import { PublishingService } from './publishing.service.js';

@ApiTags('publishing')
@ApiCookieAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Super Admin only: selected tenant' })
@Controller()
@TenantScoped()
export class PublishingController {
  constructor(private readonly publishing: PublishingService) {}

  @Post('contents/:id/publish')
  @HttpCode(200)
  @RequirePermissions('publish.publish')
  publish(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: PublishDto) {
    return this.publishing.publish(ctx, id, new Types.ObjectId(dto.versionId));
  }

  @Post('contents/:id/unpublish')
  @HttpCode(200)
  @RequirePermissions('publish.unpublish')
  unpublish(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.publishing.unpublish(ctx, id);
  }

  @Post('contents/:id/schedules')
  @RequirePermissions('publish.schedule')
  schedule(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: ScheduleDto) {
    return this.publishing.schedule(ctx, id, new Types.ObjectId(dto.versionId), dto.scheduledAt);
  }

  @Get('contents/:id/schedules')
  @RequirePermissions('content.read')
  contentSchedules(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.publishing.contentSchedules(ctx, id);
  }

  @Get('schedules')
  @RequirePermissions('content.read')
  schedules(@Ctx() ctx: RequestContext, @Query() query: ScheduleListQueryDto) {
    return this.publishing.listSchedules(ctx, query);
  }

  @Post('schedules/:scheduleId/cancel')
  @HttpCode(200)
  @RequirePermissions('publish.cancel')
  cancel(@Ctx() ctx: RequestContext, @Param('scheduleId', ParseObjectIdPipe) scheduleId: Types.ObjectId) {
    return this.publishing.cancelSchedule(ctx, scheduleId);
  }

  @Get('contents/:id/publication-history')
  @RequirePermissions('content.read')
  history(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.publishing.history(ctx, id);
  }

  @Get('publication-history')
  @RequirePermissions('content.read')
  tenantHistory(@Ctx() ctx: RequestContext, @Query() query: HistoryQueryDto) {
    return this.publishing.tenantHistory(ctx, query);
  }
}
