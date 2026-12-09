import { describe, it, expect, vi } from 'vitest';
import { initPostgres } from '../servidor/config/database.js';

describe('initPostgres (resiliencia y reintentos al arrancar PostgreSQL)', () => {
  it('reintenta ante fallos transitorios y aplica el esquema SQL al conectar', async () => {
    const queries = [];
    let selectAttempts = 0;
    const delays = [];

    class FakePool {
      constructor(opts) { this.opts = opts; }
      on() {}
      async query(sql) {
        queries.push(sql);
        if (sql === 'SELECT 1') {
          selectAttempts += 1;
          if (selectAttempts < 3) throw new Error('ECONNREFUSED');
        }
        return { rows: [] };
      }
      async end() {}
    }

    const pool = await initPostgres({
      connectionString: 'postgres://hellfall:pass@localhost:5432/hellfall',
      pgSsl: 'disable',
      maxAttempts: 4,
      retryDelayMs: 50,
      PoolClass: FakePool,
      sleep: async (ms) => { delays.push(ms); }
    });

    expect(pool).toBeInstanceOf(FakePool);
    expect(pool.opts.ssl).toBe(false);
    expect(selectAttempts).toBe(3);
    expect(delays).toEqual([50, 100]);
    expect(queries.at(-1)).toContain('CREATE TABLE IF NOT EXISTS users');
  });

  it('cierra el pool y propaga el último error si agota todos los reintentos', async () => {
    const endSpy = vi.fn(async () => {});
    class AlwaysFailPool {
      on() {}
      async query() { throw new Error('database starting up'); }
      async end() { return endSpy(); }
    }

    await expect(initPostgres({
      connectionString: 'postgres://hellfall:pass@localhost:5432/hellfall',
      maxAttempts: 2,
      retryDelayMs: 10,
      PoolClass: AlwaysFailPool,
      sleep: async () => {}
    })).rejects.toThrow('database starting up');
    expect(endSpy).toHaveBeenCalledTimes(1);
  });
});
