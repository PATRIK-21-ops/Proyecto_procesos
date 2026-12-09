# Relación entre PBIs, hitos y código

> **Anotación arquitectónica (Sprint 2 → rama `arquitectura-cliente-servidor`):** Las rutas originales de la entrega del Sprint 2 (`public/`, `src/`, `sql/`) se reorganizaron en **`cliente/`** y **`servidor/`** (incluyendo `servidor/sql/schema.sql`), y se modularizó el frontend y las capas de dominio/OAuth/BD. El detalle completo de estos cambios sobre el Sprint 2 figura en [`docs/sprint-2.md`](./sprint-2.md#anotación-de-cambios-en-el-sprint-2-por-mejora-de-la-arquitectura).

| PBI | Hito / Sprint | Dónde está implementado (`cliente/` y `servidor/`) | Estado |
|---|---|---|---|
| 1 Registro de usuario | Sprint 1 (Hito 1/2) | `servidor/domain/userRules.js`, `servidor/services/userService.js`, `servidor/api/authRoutes.js`, `cliente/js/ui/authView.js` | Implementado con validación de email y contraseña |
| 2 Confirmación de correo | Sprint 1/2 (Hito 4) | `servidor/services/emailService.js`, `servidor/services/userService.js`, `GET /api/auth/confirm` | Implementado (API Brevo HTTPS / SMTP 2525) |
| 3 Login local | Sprint 1 (Hito 2) | `servidor/services/userService.js`, `servidor/api/authRoutes.js` | Implementado |
| 4 OAuth | Sprint 1/2 (Hito 4) | `servidor/services/oauthService.js`, `servidor/api/authRoutes.js` (`/api/auth/google`, `/callback`), `cliente/js/api/apiClient.js` | Implementado (Google OAuth 2.0 con `state` anti-CSRF y `email_verified`) |
| 5 Logout | Sprint 1 (Hito 2) | `servidor/api/authRoutes.js`, `cliente/js/api/apiClient.js` | Implementado |
| 6 Mantener sesión | Sprint 1 (Hito 2) | `express-session`, `GET /api/auth/me` | Implementado; persistente en PostgreSQL |
| 7 Roles | Sprint 1 (Hito 3) | `servidor/domain/userRules.js`, `servidor/services/userService.js`, `servidor/middleware/auth.js`, `servidor/api/userRoutes.js` | Implementado |
| 8 Listar usuarios | Sprint 1 (Hito 1/3) | `GET /api/users`, `cliente/js/ui/adminView.js` | Implementado y protegido |
| 9 Comprobar usuario activo | Sprint 1 (Hito 1/3) | `GET /api/users/:id/active` | Implementado y protegido |
| 10 Eliminar usuarios | Sprint 1 (Hito 1/3) | `DELETE /api/users/:id` | Implementado como borrado lógico (`status='deleted'`) |
| 11 Persistencia | Sprint 1 (Hito 3) | `servidor/sql/schema.sql`, `servidor/config/database.js`, `servidor/repositories/*.pg.js` | Implementado con PostgreSQL (reintentos al arrancar) y fallback en memoria |
| 12 Seguridad de contraseñas | Sprint 1 (Hito 2) | `bcryptjs` en `servidor/services/userService.js` | Implementado (12 rondas con sal) |
| 13 Pruebas automatizadas | Sprint 1, 2 y 3 | `tests/*.test.js` | Implementado (12 suites con Vitest y Supertest, incluyendo arquitectura, seguridad y BD) |
| 14 Manejo de errores | Sprint 1 y 2 | `servidor/utils/AppError.js`, middleware global y `cliente/js/ui/dom.js` | Implementado |
| 15 Registro de actividad | Sprint 1 (Hito 3) | Pino en `servidor/config/logger.js`, `servidor/middleware/requestLogger.js` y `servidor/api/` | Implementado para accesos, bajas, puntuaciones y auditoría HTTP |
| 16 API backend | Sprint 1 y 2 | `servidor/api/`, `servidor/app.js` | Implementado |
| 17 Arquitectura en capas | Sprint 1, 2 y 3 | `cliente/` (`js/api`, `js/ui`, `js/game`) ↔ `servidor/` (`api`, `middleware`, `services`, `domain`, `repositories`, `sql`) | Implementado y verificado en `tests/architecture.test.js` |
| 18 Repo/GitHub Flow | Sprint 1 y 2 | `.github/workflows/ci.yml`, ramas y Pull Requests | Implementado (`docs/procesos.md`) |
| 19 Integración continua | Sprint 1 y 2 | `.github/workflows/ci.yml` | Implementado con `npm ci` y `npm run check` |
| 20 Despliegue continuo | Sprint 1 y 2 | Render (`https://hellfall-game.onrender.com`), `Dockerfile` (`HEALTHCHECK`) | Implementado y operativo |
| 21 Variables/secretos | Sprint 1 y 2 | `.env.example`, `.gitignore`, `servidor/config/env.js`, `tests/security.test.js` | Implementado y verificado contra el índice Git |
| 22 README y anexos | Sprint 1 y 2 | `README.md`, `docs/index.md`, `docs/arquitectura.md`, `docs/sprint-1.md`, `docs/sprint-2.md`, `docs/Sprint-2-HELLFALL.pdf`, `docs/PBI-MAP.md`, `docs/GUIA-PASO-A-PASO.md` | Actualizado con bundle documental completo |
| 23 Puntuaciones y ranking seguro | Sprint 2 | `servidor/domain/scoreRules.js`, `servidor/services/scoreService.js`, `servidor/repositories/scoreRepository.*.js`, `servidor/api/scoreRoutes.js` | Implementado; cálculo de puntos en servidor sin exponer emails |
| 24 Límite dinámico de bajas (`MAX_SCORE_KILLS`) | Sprint 2 | `servidor/config/env.js`, `servidor/services/scoreService.js`, `tests/scoreService.test.js` | Implementado (100000 por defecto, configurable hasta 500000) |
| 25 Desafío diario determinista | Sprint 2 | `servidor/services/challengeService.js`, `servidor/api/challengeRoutes.js`, `cliente/js/game/rng.js`, `tests/challenge.test.js`, `tests/semilla.test.js` | Implementado con semilla HMAC-SHA256 diaria (zona `Europe/Madrid`) |
| 26 Motor 2.5D, modelos voxel 3D e IA con pathfinding | Sprint 2 | `cliente/js/game/game.js`, `cliente/js/game/voxels.js`, `cliente/js/game/weapons.js` | Implementado (10 sectores temáticos, sprites direccionales, flow field, 6 jefes) |
| 27 Progresión Roguelite, economía y mercader | Sprint 2 | `cliente/js/game/game.js` | Implementado (altares de mejoras reactivas, rutas 1-3, misiones, mercader `[E]`) |
| 28 Granada EMP `[G]` y balanceo del Centinela del Escudo | Sprint 2 | `cliente/js/game/weapons.js`, `cliente/js/game/game.js` | Implementado (rebote, ruptura `3.4 s`, puñetazo `[V]` y sobrecarga) |
| 29 Protagonista único (`SLAYER`) y portal Universo SPA | Sprint 2 | `cliente/index.html`, `cliente/css/universe.css`, `cliente/js/ui/router.js`, `cliente/js/ui/homeView.js`, `cliente/js/game/portrait.js` | Implementado (`#lore`, `#guide`, `#ranking`, router `pushState`/`popstate` y `← VOLVER`) |
| 30 Nicknames persistentes en BD y ranking por periodo | Sprint 2 | `servidor/utils/nickname.js`, `servidor/sql/schema.sql`, `servidor/repositories/*.js`, `servidor/services/*.js`, `cliente/js/ui/rankingView.js`, `cliente/js/ui/profileView.js` | Implementado (nickname aleatorio, formulario al ganar/morir, tabs `Hoy/Semana/Histórico`, >0 pts y columna `Sector`) |
| 31 Medallas Arcade y transición *Screen Melt* | Sprint 2 | `cliente/js/game/game.js`, `cliente/js/ui/gameOverlayView.js` | Implementado (*Carnicero*, *Intocable*, *Cazatesoros*, *Pirómano* e informe final) |
| 32 Pantalla completa automática, pausa `ESC` y minimizar `F` | Sprint 2 | `cliente/js/game/game.js`, `cliente/css/styles.css`, `cliente/js/ui/gameView.js`, `tests/gameControls.test.js` | Implementado (Keyboard Lock en `Escape`, entrada directa y salida limpia `quitWithoutSaving`) |
| 33 Portada interactiva, demo 2.5D y estadísticas en vivo | Sprint 2 | `cliente/js/ui/heroDemo.js`, `cliente/index.html`, `cliente/js/ui/homeView.js`, `servidor/api/scoreRoutes.js` | Implementado (bucle gameplay, `GET /api/scores/stats`, cuenta atrás diaria y retratos del bestiario) |
| 34 Cumplimiento RGPD/LSSI, Open Graph y accesibilidad | Sprint 2 | `cliente/index.html`, `cliente/favicon.svg`, `cliente/og-cover.svg`, `cliente/css/universe.css` | Implementado (`#view-legal` Aviso/Privacidad/Cookies/Feedback, OG tags y `prefers-reduced-motion`) |
| 35 Envío resiliente de correos con Brevo en la nube | Sprint 2 | `servidor/services/emailService.js` | Implementado (API HTTP v3 por puerto 443 y fallback SMTP 2525 IPv4) |
| 36 Control de música BSO exclusivo de partida | Sprint 2 | `cliente/index.html`, `cliente/css/universe.css`, `cliente/js/game/game.js` | Implementado (`#music-toggle` reubicado únicamente dentro de `#view-game`) |
| 37 Desempate consistente por partida en el ranking | Sprint 3 | `servidor/repositories/scoreRepository.pg.js`, `servidor/repositories/scoreRepository.memory.js`, `tests/scoreRepository.test.js` | Implementado (`SELECT DISTINCT ON (u.id)` y `compareScores`) |
| 38 Sesión de partida firmada y validación de verosimilitud | Sprint 3 | `servidor/domain/matchSession.js`, `servidor/domain/scoreRules.js`, `servidor/services/scoreService.js`, `servidor/api/scoreRoutes.js`, `tests/api.test.js` | Implementado (`POST /api/scores/session`, `matchToken` HMAC de un solo uso y rechazo `IMPLAUSIBLE_SCORE`) |
| 39 Estadísticas personales, rachas y gráfica MI PROGRESIÓN | Sprint 3 | `servidor/domain/streaks.js`, `servidor/services/scoreService.js`, `servidor/repositories/scoreRepository.*.js`, `cliente/js/ui/profileView.js`, `tests/personalStats.test.js` | Implementado (`GET /api/scores/mine/stats`, `REPEATABLE READ` + índice SQL y verificación de `dailyChallenge`) |
| 40 Refactorización modular `cliente/` ↔ `servidor/` y documentación técnica | Sprint 3 | `cliente/`, `servidor/`, `servidor/config/database.js`, `servidor/middleware/requestLogger.js`, `docs/*`, `tests/architecture.test.js`, `tests/security.test.js`, `tests/database.test.js` | Implementado y verificado mediante pruebas automáticas de frontera, seguridad y resiliencia |

## Estado de alcance

Tanto los requisitos base del Sprint 1 como la totalidad de los PBIs del Sprint 2 (PBIs 23–36) y Sprint 3 (PBIs 37–40) están implementados, documentados en [`docs/index.md`](./index.md) y [`docs/sprint-2.md`](./sprint-2.md), y cubiertos por la suite automatizada en `tests/*.test.js`.
