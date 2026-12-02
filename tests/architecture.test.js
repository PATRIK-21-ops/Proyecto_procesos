import { describe, it, expect } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { UserRepositoryMemory } from '../src/repositories/userRepository.memory.js';
import { UserRepositoryPg } from '../src/repositories/userRepository.pg.js';
import { ScoreRepositoryMemory } from '../src/repositories/scoreRepository.memory.js';
import { ScoreRepositoryPg } from '../src/repositories/scoreRepository.pg.js';
import { OAuthService } from '../src/services/oauthService.js';
import { normalizeRankingQuery } from '../src/domain/scoreRules.js';

const ROOT = path.resolve(import.meta.dirname, '..');

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const fullPath = path.join(dir, entry.name);
      return entry.isDirectory() ? listFiles(fullPath) : fullPath;
    })
  );
  return nested.flat();
}

describe('Invariantes de arquitectura por capas y separación cliente-servidor', () => {
  it('el frontend visual y el motor del juego no contienen fetch ni rutas /api/ fuera de apiClient.js', async () => {
    const publicFiles = await listFiles(path.join(ROOT, 'public'));
    const checkedExtensions = new Set(['.html', '.js']);
    const apiClientPath = path.join(ROOT, 'public', 'js', 'api', 'apiClient.js');

    for (const filePath of publicFiles) {
      if (!checkedExtensions.has(path.extname(filePath)) || filePath === apiClientPath) continue;
      const content = await readFile(filePath, 'utf8');
      expect(content, `${path.relative(ROOT, filePath)} no debe usar fetch()`).not.toMatch(/\bfetch\s*\(/);
      expect(content, `${path.relative(ROOT, filePath)} no debe importar axios/WebSocket/io`).not.toMatch(/\b(axios|WebSocket|io)\s*\(/);
      expect(content, `${path.relative(ROOT, filePath)} no debe contener URLs '/api/'`).not.toMatch(/['"`]\/api\//);
    }
  });

  it('las rutas en src/api no importan repositorios/PostgreSQL ni ejecutan fetch externo directo', async () => {
    const apiFiles = await listFiles(path.join(ROOT, 'src', 'api'));
    for (const filePath of apiFiles) {
      const content = await readFile(filePath, 'utf8');
      expect(content, `${path.basename(filePath)} no debe consultar pg ni repositorios`).not.toMatch(/repositories\/|\.pool\.query|\bfrom\s+['"]pg['"]/);
      expect(content, `${path.basename(filePath)} no debe hacer fetch externo`).not.toMatch(/\bfetch\s*\(/);
    }
  });

  it('la capa de lógica (src/services y src/domain) no depende de Express ni del driver pg', async () => {
    const serviceFiles = await listFiles(path.join(ROOT, 'src', 'services'));
    const domainFiles = await listFiles(path.join(ROOT, 'src', 'domain'));
    for (const filePath of [...serviceFiles, ...domainFiles]) {
      const content = await readFile(filePath, 'utf8');
      expect(content, `${path.relative(ROOT, filePath)} no debe depender de express`).not.toMatch(/from\s+['"]express['"]/);
      expect(content, `${path.relative(ROOT, filePath)} no debe depender de pg`).not.toMatch(/from\s+['"]pg['"]/);
    }
  });

  it('los repositorios en memoria y PostgreSQL exponen el mismo contrato público', () => {
    const methodNames = (ClassRef) => Object.getOwnPropertyNames(ClassRef.prototype).filter((name) => name !== 'constructor');
    expect(methodNames(UserRepositoryPg)).toEqual(expect.arrayContaining(methodNames(UserRepositoryMemory)));
    expect(methodNames(ScoreRepositoryPg)).toEqual(expect.arrayContaining(methodNames(ScoreRepositoryMemory)));
  });

  it('normalizeRankingQuery normaliza filtros HTTP desde la capa de dominio', () => {
    expect(normalizeRankingQuery({ limit: '250', period: 'week', dailyOnly: 'true' })).toEqual({ limit: 50, period: 'week', dailyOnly: true });
    expect(normalizeRankingQuery({ limit: '0', period: 'unknown', dailyOnly: '0' })).toEqual({ limit: 10, period: 'all', dailyOnly: false });
  });

  it('OAuthService encapsula la construcción de URL y el intercambio de código Google fuera de authRoutes', async () => {
    const oauth = new OAuthService({
      getConfig: () => ({
        clientId: 'cid-123',
        clientSecret: 'secret-123',
        redirectUri: 'https://hellfall.example/api/auth/google/callback'
      }),
      fetchImpl: async (url) => {
        if (String(url).includes('oauth2.googleapis.com/token')) {
          return { ok: true, json: async () => ({ access_token: 'tok-abc' }) };
        }
        return { ok: true, json: async () => ({ email: 'slayer-oauth@test.local' }) };
      }
    });

    expect(oauth.buildGoogleAuthorizationUrl()).toEqual({
      configured: true,
      url: expect.stringContaining('accounts.google.com/o/oauth2/v2/auth')
    });

    let resolvedEmail = null;
    const fakeUserService = {
      async loginWithGoogle({ email }) {
        resolvedEmail = email;
        return { id: 'u-oauth', email };
      }
    };
    const user = await oauth.authenticateWithGoogleCode('code-xyz', fakeUserService);
    expect(resolvedEmail).toBe('slayer-oauth@test.local');
    expect(user.id).toBe('u-oauth');
  });
});
