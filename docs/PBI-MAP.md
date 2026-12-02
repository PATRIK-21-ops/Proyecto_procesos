# Relación entre PBIs, hitos y código

| PBI | Hito / Sprint | Dónde está implementado | Estado en `main` |
|---|---|---|---|
| 1 Registro de usuario | Sprint 1 (Hito 1/2) | `src/services/userService.js`, `src/api/authRoutes.js`, `public/js/ui/main.js` | Implementado con validación de email y contraseña |
| 2 Confirmación de correo | Sprint 1/2 (Hito 4) | `src/services/emailService.js`, `src/services/userService.js`, `GET /api/auth/confirm` | Implementado (API Brevo HTTPS / SMTP 2525) |
| 3 Login local | Sprint 1 (Hito 2) | `src/services/userService.js`, `src/api/authRoutes.js` | Implementado |
| 4 OAuth | Sprint 1 (Hito 4) | `src/api/authRoutes.js` (`/api/auth/google`, `/callback`), `UserService.loginWithGoogle` | Implementado (Google OAuth 2.0) |
| 5 Logout | Sprint 1 (Hito 2) | `src/api/authRoutes.js`, `public/js/api/apiClient.js` | Implementado |
| 6 Mantener sesión | Sprint 1 (Hito 2) | `express-session`, `GET /api/auth/me` | Implementado; persistente en PostgreSQL |
| 7 Roles | Sprint 1 (Hito 3) | `src/services/userService.js`, `src/middleware/auth.js`, `src/api/userRoutes.js` | Implementado |
| 8 Listar usuarios | Sprint 1 (Hito 1/3) | `GET /api/users`, panel admin | Implementado y protegido |
| 9 Comprobar usuario activo | Sprint 1 (Hito 1/3) | `GET /api/users/:id/active` | Implementado y protegido |
| 10 Eliminar usuarios | Sprint 1 (Hito 1/3) | `DELETE /api/users/:id` | Implementado como borrado lógico (`status='deleted'`) |
| 11 Persistencia | Sprint 1 (Hito 3) | `sql/schema.sql`, `src/repositories/*pg.js` | Implementado con PostgreSQL y fallback en memoria |
| 12 Seguridad de contraseñas | Sprint 1 (Hito 2) | `bcryptjs` en `UserService` | Implementado (12 rondas con sal) |
| 13 Pruebas automatizadas | Sprint 1 y 2 | `tests/*.test.js` | Implementado (7 suites con Vitest y Supertest) |
| 14 Manejo de errores | Sprint 1 y 2 | `src/utils/AppError.js`, middleware global y avisos UI | Implementado |
| 15 Registro de actividad | Sprint 1 (Hito 3) | Pino en `src/config/logger.js` y rutas API | Implementado para accesos, bajas y puntuaciones |
| 16 API backend | Sprint 1 y 2 | `src/api/`, `src/app.js` | Implementado |
| 17 Arquitectura en capas | Sprint 1 y 2 | `src/api`, `src/services`, `src/repositories`, `public/js/api`, `public/js/ui` | Implementado |
| 18 Repo/GitHub Flow | Sprint 1 y 2 | `.github/workflows/ci.yml`, ramas y Pull Requests | Implementado e integrado en `main` |
| 19 Integración continua | Sprint 1 y 2 | `.github/workflows/ci.yml` | Implementado con ejecución de `npm test` |
| 20 Despliegue continuo | Sprint 1 y 2 | Render (`https://hellfall-game.onrender.com`) | Implementado y operativo |
| 21 Variables/secretos | Sprint 1 y 2 | `.env.example`, `.gitignore`, `src/config/env.js` | Implementado |
| 22 README y anexos | Sprint 1 y 2 | `README.md`, `docs/PBI-MAP.md`, `docs/GUIA-PASO-A-PASO.md`, `docs/Sprint-2-HELLFALL.pdf` | Actualizado en `main` |
| 23 Puntuaciones y ranking seguro | Sprint 2 | `src/services/scoreService.js`, `src/repositories/scoreRepository.*.js`, `src/api/scoreRoutes.js` | Implementado; cálculo de puntos en servidor sin exponer emails |
| 24 Límite dinámico de bajas (`MAX_SCORE_KILLS`) | Sprint 2 | `src/config/env.js`, `src/services/scoreService.js`, `tests/scoreService.test.js` | Implementado (100000 por defecto, configurable hasta 500000) |
| 25 Desafío diario determinista | Sprint 2 | `src/services/challengeService.js`, `src/api/challengeRoutes.js`, `public/js/game/rng.js`, `tests/challenge.test.js`, `tests/semilla.test.js` | Implementado con semilla HMAC-SHA256 diaria (zona `Europe/Madrid`) |
| 26 Motor 2.5D, modelos voxel 3D e IA con pathfinding | Sprint 2 | `public/js/game/game.js`, `public/js/game/voxels.js`, `public/js/game/weapons.js` | Implementado (10 sectores temáticos, sprites direccionales, flow field, 6 jefes) |
| 27 Progresión Roguelite, economía y mercader | Sprint 2 | `public/js/game/game.js` | Implementado (altares de mejoras reactivas, rutas 1-3, misiones, mercader `[E]`) |
| 28 Granada EMP `[G]` y balanceo del Centinela del Escudo | Sprint 2 | `public/js/game/weapons.js`, `public/js/game/game.js` | Implementado (rebote, ruptura `3.4 s`, puñetazo `[V]` y sobrecarga) |
| 29 Protagonista único (`SLAYER`) y portal Universo SPA | Sprint 2 | `public/index.html`, `public/css/universe.css`, `public/js/ui/main.js`, `public/js/game/portrait.js` | Implementado (`#lore`, `#guide`, `#ranking`, router `pushState`/`popstate` y `← VOLVER`) |
| 30 Nicknames persistentes en BD y ranking por periodo | Sprint 2 | `src/utils/nickname.js`, `sql/schema.sql`, `src/repositories/*.js`, `src/services/*.js`, `src/api/*.js`, `public/js/ui/main.js` | Implementado (nickname aleatorio, formulario al ganar/morir, tabs `Hoy/Semana/Histórico`, >0 pts y columna `Sector`) |
| 31 Medallas Arcade y transición *Screen Melt* | Sprint 2 | `public/js/game/game.js`, `public/js/ui/main.js` | Implementado (*Carnicero*, *Intocable*, *Cazatesoros*, *Pirómano* e informe final) |
| 32 Pantalla completa automática, pausa `ESC` y minimizar `F` | Sprint 2 | `public/js/game/game.js`, `public/css/styles.css`, `public/js/ui/main.js`, `tests/gameControls.test.js` | Implementado (Keyboard Lock en `Escape`, entrada directa y salida limpia `quitWithoutSaving`) |
| 33 Portada interactiva, demo 2.5D y estadísticas en vivo | Sprint 2 | `public/js/ui/heroDemo.js`, `public/index.html`, `public/js/ui/main.js`, `src/api/scoreRoutes.js` | Implementado (bucle gameplay, `GET /api/scores/stats`, cuenta atrás diaria y retratos del bestiario) |
| 34 Cumplimiento RGPD/LSSI, Open Graph y accesibilidad | Sprint 2 | `public/index.html`, `public/favicon.svg`, `public/og-cover.svg`, `public/css/universe.css` | Implementado (`#view-legal` Aviso/Privacidad/Cookies/Feedback, OG tags y `prefers-reduced-motion`) |
| 35 Envío resiliente de correos con Brevo en la nube | Sprint 2 | `src/services/emailService.js` | Implementado (API HTTP v3 por puerto 443 y fallback SMTP 2525 IPv4) |
| 36 Control de música BSO exclusivo de partida | Sprint 2 | `public/index.html`, `public/css/universe.css`, `public/js/game/game.js` | Implementado (`#music-toggle` reubicado únicamente dentro de `#view-game`) |
| 37 Desempate consistente por partida en el ranking | Sprint 3 | `src/repositories/scoreRepository.pg.js`, `src/repositories/scoreRepository.memory.js`, `tests/scoreRepository.test.js` | Implementado (`SELECT DISTINCT ON (u.id)` y `compareScores`) |
| 38 Sesión de partida firmada y validación de verosimilitud | Sprint 3 | `src/domain/matchSession.js`, `src/domain/scoreRules.js`, `src/services/scoreService.js`, `src/api/scoreRoutes.js`, `tests/api.test.js` | Implementado (`POST /api/scores/session`, `matchToken` HMAC de un solo uso y rechazo `IMPLAUSIBLE_SCORE`) |
| 39 Estadísticas personales, rachas y gráfica MI PROGRESIÓN | Sprint 3 | `src/domain/streaks.js`, `src/services/scoreService.js`, `src/repositories/scoreRepository.*.js`, `public/js/ui/profileView.js`, `tests/personalStats.test.js` | Implementado (`GET /api/scores/mine/stats`, `REPEATABLE READ` + índice SQL y verificación de `dailyChallenge`) |
| 40 Refactorización modular de capas y documentación técnica | Sprint 3 | `src/domain/*`, `src/services/oauthService.js`, `src/api/probeRoutes.js`, `public/js/ui/*.js`, `docs/REQUISITOS-SPRINTS.md`, `docs/DECISIONES-DE-DISENO.md`, `tests/architecture.test.js` | Implementado y verificado mediante pruebas automáticas de frontera de capas |

## Estado de alcance

Tanto los requisitos base del Sprint 1 como la totalidad de los PBIs del Sprint 2 (PBIs 23–36) y Sprint 3 (PBIs 37–40) están implementados, documentados en [`docs/REQUISITOS-SPRINTS.md`](./REQUISITOS-SPRINTS.md) y [`docs/DECISIONES-DE-DISENO.md`](./DECISIONES-DE-DISENO.md), y cubiertos por la suite automatizada en `tests/*.test.js`.
