import request, { type Response } from 'supertest';

/**
 * Buka shift seperti kasir yang hitungannya cocok: ambil daftar yang harus dihitung, lalu kirim angka yang sama.
 * Laci yang tercatat minus dihitung 0 (uang fisik tidak bisa minus). Bila daftar berubah karena kasir lain membuka shift
 * bersamaan, ulangi seperti yang dilakukan layar kasir. Bisa di-`await` langsung atau dirangkai dengan `.expect(status)`.
 */
export function openShift(http: () => unknown, token: string) {
  let expected: number | null = null;
  const auth = { Authorization: `Bearer ${token}` };
  const run = async (): Promise<Response> => {
    let res!: Response;
    for (let i = 0; i < 6; i++) {
      const p = await request(http() as never).get('/api/v1/cashier/shift/opening-preview').set(auth);
      const lines = (p.body.accounts ?? [{ accountId: '00000000-0000-4000-8000-000000000000', expectedBalance: 0 }]) as { accountId: string; expectedBalance: number }[];
      const counts = lines.map((l) => ({ accountId: l.accountId, actualBalance: Math.max(0, l.expectedBalance), ...(l.expectedBalance < 0 ? { note: 'Laci tercatat minus' } : {}) }));
      res = await request(http() as never).post('/api/v1/cashier/shift/open').set(auth).send({ counts });
      if (res.body.code !== 'OPENING_ACCOUNTS_CHANGED') break;
    }
    if (expected !== null && res.status !== expected) throw new Error(`buka shift: diharapkan ${expected}, dapat ${res.status} ${JSON.stringify(res.body)}`);
    return res;
  };
  return {
    expect(status: number) { expected = status; return this; },
    then<A = Response, B = never>(ok?: ((r: Response) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) { return run().then(ok, fail); },
  };
}
