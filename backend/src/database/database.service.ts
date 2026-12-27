import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

/** Antarmuka minimal yang sama untuk koneksi biasa maupun transaksi. */
export interface Queryable {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<R>>;
}

@Injectable()
export class DatabaseService implements Queryable, OnModuleDestroy {
  private readonly pool: pg.Pool;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.pool = new pg.Pool({
      connectionString: config.DATABASE_URL,
      max: config.DB_POOL_MAX,
    });
    // Neon memutus koneksi menganggur saat tertidur. Tanpa penangan ini, server ikut berhenti; pool membuat koneksi baru sendiri.
    this.pool.on('error', (e) => console.error(`Koneksi database terputus: ${e.message}`));
  }

  query<R extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []) {
    return this.pool.query<R>(sql, params);
  }

  /**
   * Menjalankan beberapa query dalam satu transaksi database. Bila fungsi melempar error,
   * semua perubahan dibatalkan (ROLLBACK). Dipakai untuk setiap operasi yang mengubah uang
   * atau status penting.
   */
  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  onModuleDestroy(): Promise<void> {
    return this.pool.end();
  }
}
