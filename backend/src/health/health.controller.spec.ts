import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('mengembalikan status ok beserta nama layanan dan waktu', () => {
    const result = new HealthController().check();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('brilink-pos-api');
    expect(Number.isNaN(Date.parse(result.time))).toBe(false);
  });
});
