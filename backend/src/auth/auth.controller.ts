import { Body, Controller, Get, HttpCode, HttpException, Inject, Post, Req, Res } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { AllowWhenPasswordChangeRequired, Public } from './auth.decorators.js';
import { type AuthedRequest } from './auth.guard.js';
import {
  type ChangePasswordDto,
  type ForgotPasswordDto,
  forgotPasswordSchema,
  type LoginDto,
  changePasswordSchema,
  loginSchema,
} from './auth.schemas.js';
import { PasswordResetService } from './password-reset.service.js';
import { AuthService, type AuthResult, type ClientMeta } from './auth.service.js';
import { authError } from './auth.errors.js';

export const REFRESH_COOKIE = 'brilink_refresh';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

const meta = (req: Request): ClientMeta => ({ ip: req.ip, userAgent: req.get('user-agent') });

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(PasswordResetService) private readonly resets: PasswordResetService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true, // tidak terbaca oleh JavaScript di halaman
      sameSite: 'strict', // tidak ikut terkirim dari situs lain
      secure: this.config.COOKIE_SECURE, // wajib HTTPS di produksi
      path: REFRESH_COOKIE_PATH, // hanya dikirim ke endpoint /auth
    };
  }

  private respond(res: Response, result: AuthResult) {
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...this.cookieOptions(),
      maxAge: this.config.SESSION_MAX_AGE_SECONDS * 1000,
    });
    res.set('Cache-Control', 'no-store');
    return {
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
      user: result.user,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.login(body.username, body.password, meta(req)));
  }

  /** Lupa password kasir: mencatat permintaan untuk Owner. Selalu menjawab sama agar username tidak bisa ditebak. */
  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  async forgotPassword(@Body({ schema: forgotPasswordSchema }) body: ForgotPasswordDto, @Req() req: Request) {
    await this.resets.requestForCashier(body.username, req.ip);
    return { accepted: true, message: 'Jika username terdaftar, Owner akan diberi tahu untuk mereset password Anda.' };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (!token) throw authError(401, 'SESSION_INVALID', 'Sesi berakhir, silakan login kembali');
    try {
      return this.respond(res, await this.auth.refresh(token, meta(req)));
    } catch (error) {
      // Hanya sesi yang benar-benar berakhir yang menghapus tanda login. Gangguan sesaat (mis. database
      // belum bangun) tidak boleh mengeluarkan orang yang sesinya masih sah.
      if (error instanceof HttpException && error.getStatus() === 401) res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    await this.auth.logout(token, meta(req));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  @AllowWhenPasswordChangeRequired()
  @Get('me')
  async me(@Req() req: AuthedRequest) {
    return { user: await this.auth.me(req.auth!.userId) };
  }

  @AllowWhenPasswordChangeRequired()
  @Post('change-password')
  @HttpCode(200)
  async changePassword(
    @Body({ schema: changePasswordSchema }) body: ChangePasswordDto,
    @Req() req: AuthedRequest,
  ) {
    const user = await this.auth.changePassword(
      req.auth!.userId,
      req.auth!.sessionId,
      body.currentPassword,
      body.newPassword,
      meta(req),
    );
    return { user };
  }
}
