import { Inject, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.config.BCRYPT_COST);
  }

  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  /**
   * Membandingkan dengan hash palsu supaya waktu respons untuk username yang tidak ada
   * sama dengan username yang ada (mencegah menebak username dari lamanya respons).
   */
  async verifyDummy(plain: string): Promise<void> {
    this.dummyHash ??= bcrypt.hash('tidak-dipakai-untuk-login', this.config.BCRYPT_COST);
    await bcrypt.compare(plain, await this.dummyHash);
  }
}
