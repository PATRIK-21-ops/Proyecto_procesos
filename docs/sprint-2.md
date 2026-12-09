---
type: Sprint
title: Sprint 2
description: Alcance del Sprint 2, evidencias y anotación de cambios realizados por mejora de la arquitectura.
timestamp: 2026-12-09
---

## Objetivo

Convertir la base del Sprint 1 en una aplicación completa: confirmación de cuentas por correo en entorno real (Brevo), motor roguelite 2.5D de 10 sectores con modelos voxel y granadas EMP, desafío diario determinista compartido, sistema de nicknames públicos en PostgreSQL para no exponer correos en el ranking, portal Universo SLAYER con navegación SPA y cumplimiento RGPD/LSSI.

> **Memoria oficial entregada del Sprint 2:** [Sprint-2-HELLFALL.pdf](./Sprint-2-HELLFALL.pdf) (PBIs 23–36 y evidencias originales hasta el 30 de noviembre de 2026).

## Catálogo de PBIs cerrados en el Sprint 2

| PBI | Nombre | Estado | Módulos actuales (`cliente/` y `servidor/`) |
|---|---|---|---|
| PBI 23 | Puntuaciones y ranking seguro | Hecho | `servidor/services/scoreService.js`, `servidor/domain/scoreRules.js`, `servidor/repositories/scoreRepository.*.js`, `servidor/api/scoreRoutes.js` |
| PBI 24 | Límite dinámico de bajas (`MAX_SCORE_KILLS`) | Hecho | `servidor/config/env.js`, `servidor/domain/scoreRules.js`, `tests/scoreService.test.js` |
| PBI 25 | Desafío diario determinista | Hecho | `servidor/services/challengeService.js`, `servidor/api/challengeRoutes.js`, `cliente/js/game/rng.js`, `tests/challenge.test.js`, `tests/semilla.test.js` |
| PBI 26 | Motor 2.5D voxel e IA con pathfinding | Hecho | `cliente/js/game/game.js`, `cliente/js/game/voxels.js`, `cliente/js/game/weapons.js` |
| PBI 27 | Progresión roguelite y economía | Hecho | `cliente/js/game/game.js` |
| PBI 28 | Granada EMP `[G]` y balanceo del escudo | Hecho | `cliente/js/game/weapons.js`, `cliente/js/game/game.js` |
| PBI 29 | Protagonista único (`SLAYER`) y portal SPA | Hecho | `cliente/index.html`, `cliente/css/universe.css`, `cliente/js/ui/router.js`, `cliente/js/ui/homeView.js`, `cliente/js/game/portrait.js` |
| PBI 30 | Nicknames en BD y ranking por periodo | Hecho | `servidor/utils/nickname.js`, `servidor/sql/schema.sql`, `servidor/repositories/*.js`, `cliente/js/ui/rankingView.js`, `cliente/js/ui/profileView.js` |
| PBI 31 | Medallas arcade y transición *Screen Melt* | Hecho | `cliente/js/game/game.js`, `cliente/js/ui/gameOverlayView.js` |
| PBI 32 | Pantalla completa, pausa `ESC` y minimizar `F` | Hecho | `cliente/js/game/game.js`, `cliente/css/styles.css`, `cliente/js/ui/gameView.js`, `tests/gameControls.test.js` |
| PBI 33 | Portada viva, demo 2.5D y estadísticas | Hecho | `cliente/js/ui/heroDemo.js`, `cliente/js/ui/homeView.js`, `servidor/api/scoreRoutes.js` |
| PBI 34 | Cumplimiento RGPD/LSSI y accesibilidad | Hecho | `cliente/index.html`, `cliente/favicon.svg`, `cliente/og-cover.svg`, `cliente/css/universe.css` |
| PBI 35 | Correo resiliente en despliegue cloud (Brevo) | Hecho | `servidor/services/emailService.js` |
| PBI 36 | Control de música BSO exclusivo en partida | Hecho | `cliente/index.html`, `cliente/css/universe.css`, `cliente/js/game/game.js` |

---

## Anotación de cambios en el Sprint 2 por mejora de la arquitectura

Tras cerrar el alcance funcional del Sprint 2 (recogido en [Sprint-2-HELLFALL.pdf](./Sprint-2-HELLFALL.pdf)), se realizó una **reestructuración arquitectónica en rama independiente (`arquitectura-cliente-servidor`, sobre `mejorasArquitectura`)** para reforzar la separación física entre cliente y servidor, reducir el acoplamiento de los módulos introducidos en el Sprint 2 y añadir garantías automáticas de arquitectura y seguridad. **No se alteró la funcionalidad entregada al usuario en los PBIs 23–36**, pero sí su organización interna:

### Resumen de cambios aplicados sobre el trabajo del Sprint 2

| Aspecto del Sprint 2 | Estado original (PDF Sprint 2) | Cambio realizado por mejora de arquitectura | Motivo técnico |
|---|---|---|---|
| **Estructura raíz cliente / servidor** | Carpetas `public/`, `src/` y `sql/` separadas en la raíz | Reorganización explícita en **`cliente/`** (antes `public/`) y **`servidor/`** (antes `src/` + `servidor/sql/schema.sql`) | Hacer visible e inequívoca la frontera cliente-servidor desde el nivel raíz del repositorio, siguiendo un patrón claro `cliente/` ↔ `servidor/`. |
| **Presentación web y portal SPA (PBIs 29, 30, 33)** | Gran parte de la lógica de vistas convivía en un monolito `public/js/ui/main.js` (~1080 líneas) y el HTML contenía enlaces directos a `/api/auth/google` | División de `cliente/js/ui/` en módulos pequeños por responsabilidad (`dom.js`, `state.js`, `router.js`, `homeView.js`, `rankingView.js`, `profileView.js`, `adminView.js`, `authView.js`, `gameOverlayView.js`, `gameView.js` y `main.js`) y centralización absoluta de `/api/*` y OAuth en `cliente/js/api/apiClient.js` | Mejorar mantenibilidad, legibilidad por vista y asegurar que ningún módulo de interfaz ni HTML conozca rutas `/api/` ni haga `fetch`. |
| **Google OAuth 2.0 (PBI 4 / Sprint 1–2)** | `authRoutes.js` ejecutaba directamente `fetch` contra Google y no validaba parámetro `state` ni `email_verified` | Extracción de la lógica externa a **`servidor/services/oauthService.js`** + generación y validación de **`state` anti-CSRF** en sesión (`timingSafeEqual`) y rechazo de cuentas con `email_verified === false` | Desacoplar llamadas externas HTTP de la capa de rutas Express y cerrar el riesgo de *Login CSRF* en el callback OAuth. |
| **Reglas de negocio y ranking (PBIs 23, 24, 30)** | Validaciones y normalizaciones mezcladas en servicios y rutas (`scoreService.js`, `userService.js`, `scoreRoutes.js`) | Extracción de reglas puras a **`servidor/domain/`** (`userRules.js`, `scoreRules.js`, `streaks.js`, `matchSession.js`) dejando `servidor/api/` solo como adaptadores HTTP | Permitir probar las reglas de dominio sin Express ni BD y mantener fronteras de capas estrictas. |
| **Arranque de PostgreSQL y auditoría HTTP (PBIs 11, 15, 30)** | Conexión única en `server.js` (`await pool.query('SELECT 1')`) sin reintentos ante arranques lentos y sin middleware dedicado de latencia HTTP | Creación de **`servidor/config/database.js`** (reintentos exponenciales al conectar y aplicar `servidor/sql/schema.sql`) y **`servidor/middleware/requestLogger.js`** (auditoría estructurada Pino en `/api/*`) | Evitar fallos en arranques fríos en Docker/Render y mejorar trazabilidad operativa de peticiones API. |
| **Pruebas de arquitectura, seguridad y CI/Docker (PBIs 13, 19, 21)** | Pruebas funcionales en `tests/`, `ci.yml` con `npm install` + `npm test`, `Dockerfile` con `COPY . .` | Incorporación de **`tests/architecture.test.js`** (fronteras `cliente/` ↔ `servidor/`), **`tests/security.test.js`** (comprobación del índice Git contra `.env`/secretos y validación de producción) y **`tests/database.test.js`**; CI actualizado a `npm ci` + `npm run check` y `Dockerfile` con `npm ci --omit=dev`, copia selectiva (`cliente/` y `servidor/`) y `HEALTHCHECK` | Detectar automáticamente cualquier ruptura de capas o fuga accidental de secretos antes de integrar una Pull Request. |
| **Documentación del proyecto (PBI 22)** | Documentos sueltos en `docs/` (`PBI-MAP.md`, `GUIA-PASO-A-PASO.md`, PDF) | Bundle estructurado en `docs/` (`index.md`, `arquitectura.md`, `procesos.md`, `sprint-1.md`, `sprint-2.md`, `log.md`, `REQUISITOS-SPRINTS.md`, `DECISIONES-DE-DISENO.md` con ADR-01..ADR-09) | Facilitar la trazabilidad entre requisitos, decisiones arquitectónicas, pruebas y evolución por sprint. |

> **Nota sobre `docs/Sprint-2-HELLFALL.pdf`:** El documento PDF entregado al cierre del Sprint 2 se conserva íntegro como registro histórico del 30 de noviembre de 2026; las rutas `src/`, `public/` y `sql/` citadas en sus tablas corresponden desde esta refactorización a `servidor/`, `cliente/` y `servidor/sql/` respectivamente.
