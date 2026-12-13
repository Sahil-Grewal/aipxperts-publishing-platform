import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import { Ctx, RequirePermissions, TenantScoped } from '../common/decorators/auth.decorators.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import type { RequestContext } from '../common/types/request-context.js';
import { ContentService } from './content.service.js';
import { CreateContentDto, CreateTranslationDto, ListContentQueryDto, UpdateContentDto } from './dto/content.dto.js';

@ApiTags('content')
@ApiCookieAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Super Admin only: selected tenant' })
@Controller('contents')
@TenantScoped()
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get()
  @RequirePermissions('content.read')
  list(@Ctx() ctx: RequestContext, @Query() query: ListContentQueryDto) {
    return this.content.list(ctx, query);
  }

  @Post()
  @RequirePermissions('content.create')
  create(@Ctx() ctx: RequestContext, @Body() dto: CreateContentDto) {
    return this.content.create(ctx, dto);
  }

  @Get(':id')
  @RequirePermissions('content.read')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.content.get(ctx, id);
  }

  @Patch(':id')
  @RequirePermissions('content.update')
  update(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: UpdateContentDto) {
    return this.content.update(ctx, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('content.delete')
  remove(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.content.remove(ctx, id);
  }

  @Post(':id/translations')
  @RequirePermissions('content.create')
  createTranslation(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: CreateTranslationDto) {
    return this.content.createTranslation(ctx, id, dto);
  }

  @Get(':id/versions')
  @RequirePermissions('content.read')
  versions(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.content.listVersions(ctx, id);
  }

  @Get(':id/versions/:versionId')
  @RequirePermissions('content.read')
  version(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('versionId', ParseObjectIdPipe) versionId: Types.ObjectId,
  ) {
    return this.content.getVersion(ctx, id, versionId);
  }

  @Post(':id/versions/:versionId/restore')
  @RequirePermissions('content.restore')
  restore(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('versionId', ParseObjectIdPipe) versionId: Types.ObjectId,
  ) {
    return this.content.restore(ctx, id, versionId);
  }
}
