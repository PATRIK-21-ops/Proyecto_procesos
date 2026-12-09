import { describe, expect, it } from 'vitest';
import { postgresTestConnection } from './helpers/postgresTestConfig.js';

describe('Configuración de las pruebas PostgreSQL', () => {
  it.each([undefined, 'false'])('permite omitir PostgreSQL en local sin URL (CI=%s)', (ci) => {
    expect(postgresTestConnection({ CI: ci })).toBeNull();
  });

  it('exige una base de pruebas cuando CI=true', () => {
    expect(() => postgresTestConnection({ CI: 'true' })).toThrow('TEST_DATABASE_URL es obligatoria en CI');
  });

  it.each([undefined, 'false', 'true'])('usa la URL explícita en cualquier entorno (CI=%s)', (ci) => {
    const url = 'postgresql://test@localhost/test';
    expect(postgresTestConnection({ CI: ci, TEST_DATABASE_URL: url })).toBe(url);
  });
});
