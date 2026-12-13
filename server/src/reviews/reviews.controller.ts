import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import { Ctx, RequirePermissions, TenantScoped } from '../common/decorators/auth.decorators.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import type { RequestContext } from '../common/types/request-context.js';
import { ApproveDto, QueueQueryDto, RejectDto, RevokeDto } from './dto/review.dto.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('reviews')
@ApiCookieAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Super Admin only: selected tenant' })
@Controller()
@TenantScoped()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post('contents/:id/versions/:versionId/submit')
  @HttpCode(200)
  @RequirePermissions('content.submit')
  submit(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Param('versionId', ParseObjectIdPipe) versionId: Types.ObjectId) {
    return this.reviews.submit(ctx, id, versionId);
  }

  @Post('contents/:id/versions/:versionId/approve')
  @HttpCode(200)
  @RequirePermissions('review.decide')
  approve(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('versionId', ParseObjectIdPipe) versionId: Types.ObjectId,
    @Body() dto: ApproveDto,
  ) {
    return this.reviews.approve(ctx, id, versionId, dto.comment);
  }

  @Post('contents/:id/versions/:versionId/reject')
  @HttpCode(200)
  @RequirePermissions('review.decide')
  reject(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('versionId', ParseObjectIdPipe) versionId: Types.ObjectId,
    @Body() dto: RejectDto,
  ) {
    return this.reviews.reject(ctx, id, versionId, dto.reason);
  }

  @Post('contents/:id/versions/:versionId/revoke')
  @HttpCode(200)
  @RequirePermissions('review.revoke')
  revoke(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('versionId', ParseObjectIdPipe) versionId: Types.ObjectId,
    @Body() dto: RevokeDto,
  ) {
    return this.reviews.revoke(ctx, id, versionId, dto.reason);
  }

  @Get('reviews/queue')
  @RequirePermissions('review.decide')
  queue(@Ctx() ctx: RequestContext, @Query() query: QueueQueryDto) {
    return this.reviews.queue(ctx, query);
  }
}
