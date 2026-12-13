import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, Public } from '../common/decorators/auth.decorators.js';
import { AuthRateLimited } from '../common/throttling/throttling.js';
import type { AuthUser } from '../common/types/request-context.js';
import type { AppConfig } from '../config/app-config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AUTH_COOKIE, clearAuthCookie, setAuthCookie } from './auth-cookie.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';

/**
 * PDF AUTH-1: email + password login returning a JWT. The JWT is delivered only
 * as an httpOnly cookie, never in the body (our assumption A-22).
 * There is no public self-registration: users are created by Tenant Admins
 * (or a Super Admin) via /users, or by the development seed (A-24).
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @AuthRateLimited()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { token, userId } = await this.auth.login(dto.email, dto.password);
    setAuthCookie(res, token, this.config);
    return this.auth.sessionForUserId(userId);
  }

  /** Public so an expired session can still clear its cookie. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[AUTH_COOKIE]);
    clearAuthCookie(res, this.config);
  }

  @ApiCookieAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.session(user);
  }
}
