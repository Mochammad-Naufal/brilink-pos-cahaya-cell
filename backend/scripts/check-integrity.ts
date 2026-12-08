// Pengecek konsistensi data keuangan. Keluar dengan kode 1 bila ada pelanggaran.
// Dipakai manual (npm run db:check), di tes otomatis, dan kelak di endpoint pemeriksaan Owner.
import pg from 'pg';
import { connectionString } from '../prisma/seed/db.js';

export interface Violation {
  rule: string;
  detail: string;
}

export async function checkIntegrity(pool: pg.Pool | pg.PoolClient): Promise<Violation[]> {
  const v: Violation[] = [];

  // 1. Saldo rekening = saldo awal tercatat di buku besar: jumlah (debit - kredit) baris rekening
  const balances = await pool.query<{ id: string; name: string; current_balance: string; ledger_sum: string }>(
    `SELECT a.id, a.name, a.current_balance::text,
            COALESCE(SUM(CASE l.side WHEN 'DEBIT' THEN l.amount ELSE -l.amount END), 0)::text AS ledger_sum
       FROM operational_accounts a
       LEFT JOIN ledger_entries l ON l.operational_account_id = a.id
      GROUP BY a.id`,
  );
  for (const r of balances.rows) {
    if (r.current_balance !== r.ledger_sum) {
      v.push({ rule: 'SALDO_SAMA_BUKU_BESAR', detail: `${r.name}: saldo ${r.current_balance} != buku besar ${r.ledger_sum}` });
    }
  }

  // 2. Baris terakhir running_balance_after = saldo sekarang
  const running = await pool.query<{ name: string; current_balance: string; last_running: string | null }>(
    `SELECT a.name, a.current_balance::text,
            (SELECT l.running_balance_after::text FROM ledger_entries l
              WHERE l.operational_account_id = a.id ORDER BY l.created_at DESC, l.id DESC LIMIT 1) AS last_running
       FROM operational_accounts a`,
  );
  for (const r of running.rows) {
    if (r.last_running !== null && r.last_running !== r.current_balance) {
      v.push({ rule: 'RUNNING_BALANCE_TERAKHIR', detail: `${r.name}: ${r.last_running} != ${r.current_balance}` });
    }
  }

  // 3. Setiap jurnal seimbang (debit = kredit = total) dan punya >= 2 baris
  const journals = await pool.query<{ journal_number: string; d: string; c: string; total: string; n: string }>(
    `SELECT j.journal_number, j.total_amount::text AS total,
            COALESCE(SUM(l.amount) FILTER (WHERE l.side = 'DEBIT'), 0)::text AS d,
            COALESCE(SUM(l.amount) FILTER (WHERE l.side = 'CREDIT'), 0)::text AS c,
            COUNT(l.id)::text AS n
       FROM journal_entries j LEFT JOIN ledger_entries l ON l.journal_entry_id = j.id
      GROUP BY j.id`,
  );
  for (const r of journals.rows) {
    if (r.d !== r.c || r.d !== r.total || Number(r.n) < 2) {
      v.push({ rule: 'JURNAL_SEIMBANG', detail: `${r.journal_number}: debit ${r.d}, kredit ${r.c}, total ${r.total}, baris ${r.n}` });
    }
  }

  // 4. COA di buku besar sama dengan COA milik rekening
  const coa = await pool.query<{ id: string }>(
    `SELECT l.id FROM ledger_entries l JOIN operational_accounts a ON a.id = l.operational_account_id
      WHERE l.coa_account_id <> a.coa_account_id`,
  );
  for (const r of coa.rows) v.push({ rule: 'COA_SESUAI_REKENING', detail: `ledger ${r.id}` });

  return v;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('check-integrity.ts')) {
  const pool = new pg.Pool({ connectionString: connectionString(), max: 1 });
  const violations = await checkIntegrity(pool);
  await pool.end();
  if (violations.length === 0) {
    console.log('Integritas OK: saldo, jurnal, dan buku besar konsisten.');
  } else {
    console.error(`${violations.length} pelanggaran ditemukan:`);
    for (const x of violations) console.error(` - [${x.rule}] ${x.detail}`);
    process.exit(1);
  }
}
