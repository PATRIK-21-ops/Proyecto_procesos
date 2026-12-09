import 'dotenv/config';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createLogger } from './config/logger.js';
import { initPostgres } from './config/database.js';
import { UserRepositoryMemory } from './repositories/userRepository.memory.js';
import { UserRepositoryPg } from './repositories/userRepository.pg.js';
import { ScoreRepositoryMemory } from './repositories/scoreRepository.memory.js';
import { ScoreRepositoryPg } from './repositories/scoreRepository.pg.js';
import { UserService } from './services/userService.js';
import { ScoreService } from './services/scoreService.js';
import { ChallengeService } from './services/challengeService.js';
import { OAuthService } from './services/oauthService.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);
let pool;
let sessionStore;

async function main() {
  let userRepository;
  let scoreRepository;
  if (config.databaseUrl) {
    pool = await initPostgres({
      connectionString: config.databaseUrl,
      pgSsl: config.pgSsl,
      logger
    });
    userRepository = new UserRepositoryPg(pool);
    scoreRepository = new ScoreRepositoryPg(pool);
    const PgStore = connectPgSimple(session);
    sessionStore = new PgStore({ pool, tableName: 'session', createTableIfMissing: true, pruneSessionInterval: 15 * 60 });
  } else {
    userRepository = new UserRepositoryMemory();
    scoreRepository = new ScoreRepositoryMemory(userRepository);
    logger.warn({ event: 'storage.memory' }, 'Sin DATABASE_URL: se usa memoria y se perderán los datos al reiniciar. Configura PostgreSQL para persistencia real.');
  }

  const userService = new UserService(userRepository);
  // El mismo servicio firma la semilla del día y valida las partidas diarias al guardarlas
  const challengeService = new ChallengeService({ secret: config.sessionSecret });
  const oauthService = new OAuthService();
  const scoreService = new ScoreService(scoreRepository, {
    maxKills: config.maxScoreKills,
    challengeService,
    sessionSecret: config.sessionSecret,
    requireMatchToken: true
  });
  if (config.adminEmail && config.adminPassword) {
    const admin = await userService.ensureAdmin(config.adminEmail, config.adminPassword);
    logger.info({ event: 'admin.ready', userId: admin.id }, 'Cuenta de administrador preparada');
  } else {
    logger.warn({ event: 'admin.not_configured' }, 'Configura ADMIN_EMAIL y ADMIN_PASSWORD para crear el primer administrador.');
  }

  const app = createApp({
    userService,
    scoreService,
    challengeService,
    oauthService,
    sessionStore,
    sessionSecret: config.sessionSecret,
    production: config.production,
    logger
  });
  const server = app.listen(config.port, () => {
    logger.info({ event: 'server.ready', port: config.port, mode: config.nodeEnv }, `HELLFALL disponible en http://localhost:${config.port}`);
  });

  const shutdown = async (signal) => {
    logger.info({ event: 'server.shutdown', signal }, 'Cerrando servidor');
    server.close(async () => {
      try {
        if (sessionStore?.close) await new Promise((resolve) => sessionStore.close(resolve));
        if (pool) await pool.end();
      } finally {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ event: 'server.startup.failed', err: error }, 'No se pudo iniciar el servidor');
  process.exit(1);
});
