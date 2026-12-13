import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export interface JwtPayload {
  sub: string;
  /** User tokenVersion at sign-in time. */
  tv: number;
}

export type VerifyResult = { ok: true; payload: JwtPayload } | { ok: false; reason: 'expired' | 'invalid' };

@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  sign(payload: JwtPayload): Promise<string> {
    return this.jwt.signAsync(payload);
  }

  async verify(token: string | undefined): Promise<VerifyResult> {
    if (!token) return { ok: false, reason: 'invalid' };
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, { algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string' || typeof payload.tv !== 'number') {
        return { ok: false, reason: 'invalid' };
      }
      return { ok: true, payload };
    } catch (error) {
      return { ok: false, reason: (error as Error).name === 'TokenExpiredError' ? 'expired' : 'invalid' };
    }
  }
}
