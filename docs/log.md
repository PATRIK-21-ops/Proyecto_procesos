# Log cronológico del proyecto — HELLFALL

Registro resumido y comprobable de la evolución del repositorio por ramas, entregas y mejoras arquitectónicas.

## Cronología

- **2026-12-09 · Rama `arquitectura-cliente-servidor`:** separación física explícita `cliente/` (antes `public/`) y `servidor/` (antes `src/` + `servidor/sql/schema.sql`); añadido `servidor/config/database.js` con reintentos de conexión a PostgreSQL, `servidor/middleware/requestLogger.js`, protección `state` anti-CSRF y verificación `email_verified` en Google OAuth 2.0, `tests/security.test.js`, `tests/database.test.js`, `Dockerfile` endurecido con `HEALTHCHECK`, CI con `npm ci` + `npm run check`, bundle documental en `docs/` y anotación formal en `docs/sprint-2.md` de los cambios aplicados sobre el Sprint 2 por mejora de la arquitectura (ADR-09).
- **2026-12 · Rama `mejorasArquitectura` (`0247a61`, `2bf72ce`, `b9a0b91`):** extracción de `domain/`, `OAuthService`, `probeRoutes`, modularización del frontend en `js/ui/*View.js`, centralización total de `/api/` en `apiClient.js`, creación de `docs/REQUISITOS-SPRINTS.md`, `docs/DECISIONES-DE-DISENO.md` y `tests/architecture.test.js`.
- **2026-12 · Rama `mejorasSprint3` (`7acd0ea`, `e35c68d`, `37a7cad`, `c5bdddb`):** desempate consistente por fila única en el ranking (`SELECT DISTINCT ON (u.id)` y `compareScores`), validación de verosimilitud + `matchToken` HMAC firmado (`POST /api/scores/session`), verificación en servidor del desafío diario y panel de estadísticas personales + rachas en horario `Europe/Madrid` (`GET /api/scores/mine/stats`).
- **2026-11-30 · Cierre Sprint 2 en `main` (`64bdde6`, `606177c`):** actualización de PBIs, guía, README y memoria técnica [Sprint-2-HELLFALL.pdf](./Sprint-2-HELLFALL.pdf); inicio directo sin comandos repetidos y bloqueo `ESC` / minimizado `F` en pantalla completa (`tests/gameControls.test.js`).
- **2026-11-21 · PR `#11` (`MEJORIAS`, `a401edd`):** protagonista único `SLAYER`, portal Universo SPA (`#lore`, `#guide`, `#ranking`, `#legal`), nicknames persistentes en PostgreSQL, granadas EMP `[G]` y portada interactiva.
- **2026-11-21 · PR `#10` (`feature/desafio-diario`, `fd09e9d`):** desafío diario determinista con semilla HMAC (`GET /api/challenge/today`, `rng.js`, `tests/challenge.test.js`, `tests/semilla.test.js`).
- **2026-11-19 · PR `#6` (`contenidoJuego`, `2f5bfbf`):** motor roguelite de 10 sectores, modelos voxel 3D, mercader, altares, jefes y *Screen Melt*.
- **2026-11-17 · PR `#5` (`confirmacionCorreo*`):** confirmación de cuenta por correo mediante Brevo HTTPS v3 y fallback SMTP 2525 IPv4.
- **2026-10 / 2026-11 · Sprint 1 (`feat/hellfall-base`, `hito4`):** arquitectura base por capas, usuarios, bcrypt, sesiones, CSRF, RBAC, PostgreSQL, Docker, CI y despliegue en Render.
