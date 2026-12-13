import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import { Ctx, RequirePermissions } from '../common/decorators/auth.decorators.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import type { RequestContext } from '../common/types/request-context.js';
import { ChangeRoleDto, CreateUserDto } from './dto/user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiCookieAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Super Admin only: selected tenant' })
@Controller('users')
@RequirePermissions('users.manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.users.listForTenant(ctx.tenantId);
  }

  @Post()
  create(@Ctx() ctx: RequestContext, @Body() dto: CreateUserDto) {
    return this.users.create(ctx, dto);
  }

  @Patch(':id/role')
  changeRole(@Ctx() ctx: RequestContext, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: ChangeRoleDto) {
    return this.users.changeRole(ctx, id, dto);
  }
}
