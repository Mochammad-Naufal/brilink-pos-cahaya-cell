import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { sweepOverdueShifts } from '../common/shift-sweep.js';
import { DatabaseService } from '../database/database.service.js';

const INTERVAL_MS = 5 * 60_000;

/** Menutup otomatis shift yang terlewat, berkala. Penyapuan malas di endpoint tetap berjalan, jadi ini hanya menjaga data Owner tetap mutakhir. */
@Injectable()
export class ShiftSweeper implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(ShiftSweeper.name);
  private timer: NodeJS.Timeout | null = null;
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => {
      sweepOverdueShifts(this.db).then(
        (n) => n > 0 && this.log.log(`${n} shift ditutup otomatis`),
        (e: unknown) => this.log.error(`Penyapuan shift gagal: ${e instanceof Error ? e.message : String(e)}`),
      );
    }, INTERVAL_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }
}
