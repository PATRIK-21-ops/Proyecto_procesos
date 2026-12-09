import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadConfig } from '../servidor/config/env.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

describe('Seguridad del repositorio y configuración de secretos', () => {
  it('no versiona archivos .env reales, bases de datos locales ni claves privadas en el índice de Git', () => {
    const tracked = git('ls-files').split(/\r?\n/).filter(Boolean);
    const forbidden = tracked.filter((file) =>
      (/(^|\/)\.env(\.|$)/i.test(file) && file !== '.env.example') ||
      /\.(sqlite3?|db|pem|key)$/i.test(file)
    );

    expect(forbidden).toEqual([]);
    expect(() => git('check-ignore', '-q', '.env')).not.toThrow();
  });

  it('rechaza arrancar en producción sin SESSION_SECRET robusto, DATABASE_URL o credenciales de administrador', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/i);
    expect(() => loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: 'EXAMPLE_SECRET_123456789012345678901234567890'
    })).toThrow(/SESSION_SECRET/i);
    expect(() => loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: '9f8e7d6c5b4a39281726354453627180abcdef1234567890'
    })).toThrow(/DATABASE_URL/i);
    expect(() => loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: '9f8e7d6c5b4a39281726354453627180abcdef1234567890',
      DATABASE_URL: 'postgres://user:pass@host:5432/hellfall'
    })).toThrow(/ADMIN_EMAIL/i);
  });
});
