import { describe, it, expect } from 'vitest';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { UserRepositoryMemory } from '../servidor/repositories/userRepository.memory.js';
import { UserRepositoryPg } from '../servidor/repositories/userRepository.pg.js';
import { ScoreRepositoryMemory } from '../servidor/repositories/scoreRepository.memory.js';
import { ScoreRepositoryPg } from '../servidor/repositories/scoreRepository.pg.js';
import { OAuthService } from '../servidor/services/oauthService.js';
import { normalizeRankingQuery } from '../servidor/domain/scoreRules.js';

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
  it('mantiene directorios raíz diferenciados cliente/ y servidor/ con esquema SQL dentro de servidor/sql/', async () => {
    await expect(access(path.join(ROOT, 'cliente', 'index.html'))).resolves.toBeUndefined();
    await expect(access(path.join(ROOT, 'servidor', 'server.js'))).resolves.toBeUndefined();
    await expect(access(path.join(ROOT, 'servidor', 'app.js'))).resolves.toBeUndefined();
    await expect(access(path.join(ROOT, 'servidor', 'sql', 'schema.sql'))).resolves.toBeUndefined();
  });

  it('cliente/ no importa código de servidor/ ni contiene fetch o rutas /api/ fuera de apiClient.js', async () => {
    const clienteFiles = await listFiles(path.join(ROOT, 'cliente'));
    const checkedExtensions = new Set(['.html', '.js']);
    const apiClientPath = path.join(ROOT, 'cliente', 'js', 'api', 'apiClient.js');

    for (const filePath of clienteFiles) {
      if (!checkedExtensions.has(path.extname(filePath))) continue;
      const content = await readFile(filePath, 'utf8');
      expect(content, `${path.relative(ROOT, filePath)} no debe importar desde servidor/`).not.toMatch(/from\s+['"][^'"]*servidor\//);
      if (filePath === apiClientPath) continue;
      expect(content, `${path.relative(ROOT, filePath)} no debe usar fetch()`).not.toMatch(/\bfetch\s*\(/);
      expect(content, `${path.relative(ROOT, filePath)} no debe importar axios/WebSocket/io`).not.toMatch(/\b(axios|WebSocket|io)\s*\(/);
      expect(content, `${path.relative(ROOT, filePath)} no debe contener URLs '/api/'`).not.toMatch(/['"`]\/api\//);
    }
  });

  it('servidor/ no importa módulos JS de cliente/', async () => {
    const servidorFiles = await listFiles(path.join(ROOT, 'servidor'));
    for (const filePath of servidorFiles) {
      if (path.extname(filePath) !== '.js') continue;
      const content = await readFile(filePath, 'utf8');
      expect(content, `${path.relative(ROOT, filePath)} no debe importar código de cliente/`).not.toMatch(/from\s+['"][^'"]*cliente\//);
    }
  });

  it('las rutas en servidor/api no importan repositorios/PostgreSQL ni ejecutan fetch externo directo', async () => {
    const apiFiles = await listFiles(path.join(ROOT, 'servidor', 'api'));
    for (const filePath of apiFiles) {
      const content = await readFile(filePath, 'utf8');
      expect(content, `${path.basename(filePath)} no debe consultar pg ni repositorios`).not.toMatch(/repositories\/|\.pool\.query|\bfrom\s+['"]pg['"]/);
      expect(content, `${path.basename(filePath)} no debe hacer fetch externo`).not.toMatch(/\bfetch\s*\(/);
    }
  });

  it('la capa de lógica (servidor/services y servidor/domain) no depende de Express ni del driver pg', async () => {
    const serviceFiles = await listFiles(path.join(ROOT, 'servidor', 'services'));
    const domainFiles = await listFiles(path.join(ROOT, 'servidor', 'domain'));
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

  it('OAuthService construye URL con state anti-CSRF y rechaza correos no verificados', async () => {
    let verifiedFlag = true;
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
        return { ok: true, json: async () => ({ email: 'slayer-oauth@test.local', email_verified: verifiedFlag }) };
      }
    });

    const auth = oauth.buildGoogleAuthorizationUrl({ state: 'csrf-state-123' });
    expect(auth.configured).toBe(true);
    expect(auth.url).toContain('accounts.google.com/o/oauth2/v2/auth');
    expect(auth.url).toContain('state=csrf-state-123');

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

    verifiedFlag = false;
    await expect(oauth.authenticateWithGoogleCode('code-xyz', fakeUserService))
      .rejects.toMatchObject({ status: 403, code: 'OAUTH_EMAIL_UNVERIFIED' });
  });
});
