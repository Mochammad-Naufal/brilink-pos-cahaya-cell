import { HttpException, HttpStatus } from '@nestjs/common';

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_TEMPORARILY_LOCKED'
  | 'TOKEN_INVALID'
  | 'SESSION_INVALID'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'WRONG_CURRENT_PASSWORD'
  | 'FORBIDDEN_ROLE'
  | 'TOO_MANY_REQUESTS';

/** Error dengan `code` stabil supaya frontend bisa membedakan kasusnya tanpa membaca teks pesan. */
export function authError(status: HttpStatus, code: AuthErrorCode, message: string, extra: object = {}) {
  return new HttpException({ statusCode: status, code, message, ...extra }, status);
}

export const invalidCredentials = () =>
  authError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Username atau password salah');
