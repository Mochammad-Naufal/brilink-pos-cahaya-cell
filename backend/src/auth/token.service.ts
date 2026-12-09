import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type { Role } from './auth.decorators.js';

const ISSUER = 'brilink-pos-api';
const AUDIENCE = 'brilink-pos-web';

export interface AccessClaims {
  userId: string;
  sessionId: string;
  role: Role;
}

@Injectable()
export class TokenService {
  private readonly secret: Uint8Array;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.secret = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
  }

  /** Access token berumur pendek; isinya hanya identitas, bukan data sensitif. */
  signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ sid: claims.sessionId, role: claims.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.config.ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.secret);
  }

  /** Mengembalikan klaim bila token sah dan belum kedaluwarsa; melempar error bila tidak. */
  async verifyAccess(token: string): Promise<AccessClaims> {
    const { payload } = await jwtVerify(token, this.secret, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      (payload.role !== 'OWNER' && payload.role !== 'CASHIER')
    ) {
      throw new Error('Klaim token tidak lengkap');
    }
    return { userId: payload.sub, sessionId: payload.sid, role: payload.role };
  }

  /** Refresh token: 256 bit acak. Hanya hash-nya yang disimpan di database. */
  newRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
