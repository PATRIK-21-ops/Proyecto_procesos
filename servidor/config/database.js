import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SCHEMA_PATH = path.resolve(__dirname, '../sql/schema.sql');

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Conecta con PostgreSQL aplicando reintentos con espera exponencial para tolerar
 * arranques fríos en contenedores Docker o nube, y aplica el esquema SQL idempotente.
 */
export async function initPostgres({
  connectionString,
  pgSsl = 'require',
  schemaPath = DEFAULT_SCHEMA_PATH,
  logger = null,
  maxAttempts = 5,
  retryDelayMs = 1500,
  PoolClass = pg.Pool,
  sleep = defaultSleep
}) {
  if (!connectionString) {
    throw new Error('Se requiere connectionString (DATABASE_URL) para inicializar PostgreSQL.');
  }
  const ssl = pgSsl === 'disable' ? false : (pgSsl === 'require' ? { rejectUnauthorized: false } : false);
  const pool = new PoolClass({
    connectionString,
    ssl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  });
  if (typeof pool.on === 'function') {
    pool.on('error', (error) => {
      logger?.error?.({ event: 'postgres.pool.error', err: error }, 'Error inesperado en el pool de PostgreSQL');
    });
  }

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await pool.query('SELECT 1');
      const schema = await readFile(schemaPath, 'utf8');
      await pool.query(schema);
      logger?.info?.({ event: 'storage.ready', mode: 'postgresql', attempt }, 'PostgreSQL preparado');
      return pool;
    } catch (error) {
      lastError = error;
      logger?.warn?.(
        { event: 'postgres.connect.retry', attempt, maxAttempts, message: error?.message },
        `Error conectando con PostgreSQL (intento ${attempt}/${maxAttempts})`
      );
      if (attempt < maxAttempts) {
        await sleep(retryDelayMs * attempt);
      }
    }
  }

  if (typeof pool.end === 'function') {
    try { await pool.end(); } catch { /* ignorar error al cerrar pool fallido */ }
  }
  throw lastError;
}
