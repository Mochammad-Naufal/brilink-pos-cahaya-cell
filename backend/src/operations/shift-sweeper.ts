import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { sweepOverdueShifts } from '../common/shift-sweep.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DatabaseService } from '../database/database.service.js';

/** Menutup otomatis shift yang terlewat, berkala. Penyapuan malas di endpoint tetap berjalan, jadi ini hanya menjaga data Owner tetap mutakhir. */
@Injectable()
export class ShiftSweeper implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(ShiftSweeper.name);
  private timer: NodeJS.Timeout | null = null;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap() {
    if (this.config.SHIFT_SWEEP_MINUTES === 0) return;
    this.timer = setInterval(() => {
      sweepOverdueShifts(this.db).then(
        (n) => n > 0 && this.log.log(`${n} shift ditutup otomatis`),
        (e: unknown) => this.log.error(`Penyapuan shift gagal: ${e instanceof Error ? e.message : String(e)}`),
      );
    }, this.config.SHIFT_SWEEP_MINUTES * 60_000);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }
}
