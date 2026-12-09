---
type: Arquitectura
title: Arquitectura de la aplicación HELLFALL
description: Separación física cliente/servidor, capas del backend y frontend, frontera HTTP y despliegue.
timestamp: 2026-12-09
---

## Estructura raíz diferenciada (`cliente/` y `servidor/`)

El repositorio separa explícitamente el código de navegador y el código de servidor en dos carpetas raíz independientes:

```text
Proyecto_procesos/
├── cliente/                 # Presentación web, adaptador HTTP único y motor 2.5D en navegador
│   ├── index.html
│   ├── css/                 # styles.css, universe.css
│   └── js/
│       ├── api/apiClient.js # Único punto del cliente con fetch() y rutas /api/*
│       ├── ui/              # Vistas modulares y router SPA (main, router, state, dom, *View)
│       └── game/            # Motor raycasting 2.5D procedural (game, voxels, weapons, portrait, fireMenu, rng)
├── servidor/                # Backend Express por capas y persistencia SQL
│   ├── server.js            # Punto de composición, arranque BD y apagado controlado
│   ├── app.js               # Aplicación Express, Helmet/CSP, sesiones, auditoría HTTP y estáticos de cliente/
│   ├── api/                 # Adaptadores HTTP delgados (auth, users, scores, challenge, probe)
│   ├── middleware/          # auth.js, csrf.js, requestLogger.js
│   ├── services/            # Casos de uso (user, score, challenge, email, oauth)
│   ├── domain/              # Reglas puras sin dependencias externas (userRules, scoreRules, streaks, matchSession)
│   ├── repositories/        # Persistencia intercambiable (*.memory.js y *.pg.js)
│   ├── config/              # env.js, logger.js, database.js (reintentos PostgreSQL)
│   ├── sql/schema.sql       # Esquema idempotente e índices PostgreSQL
│   └── utils/               # AppError.js, asyncHandler.js, nickname.js, publicUser.js
├── tests/                   # Pruebas unitarias, HTTP, arquitectura, BD y seguridad del índice Git
└── docs/                    # Documentación por sprint, requisitos, ADR y procesos
```

## Servidor (`servidor/`)

- **Composición y entrada:** [servidor/server.js](../servidor/server.js) carga la configuración validada en [servidor/config/env.js](../servidor/config/env.js), inicializa PostgreSQL mediante [servidor/config/database.js](../servidor/config/database.js) (con reintentos exponenciales ante arranques fríos) o repositorios en memoria si no existe `DATABASE_URL`, crea los servicios e inyecta sus dependencias en [servidor/app.js](../servidor/app.js).
- **Adaptadores HTTP:** [servidor/api/](../servidor/api/) contiene rutas delgadas (`authRoutes.js`, `userRoutes.js`, `scoreRoutes.js`, `challengeRoutes.js`, `probeRoutes.js`) que solo leen parámetros HTTP, delegan en servicios y formatean respuestas JSON o redirecciones.
- **Middlewares transversales:** [servidor/middleware/auth.js](../servidor/middleware/auth.js) (verificación de sesión activa y rol contra repositorio), [servidor/middleware/csrf.js](../servidor/middleware/csrf.js) (protección CSRF sincronizada con `timingSafeEqual`) y [servidor/middleware/requestLogger.js](../servidor/middleware/requestLogger.js) (auditoría estructurada con Pino de cada petición `/api/*`).
- **Servicios de aplicación:** [servidor/services/](../servidor/services/) coordina casos de uso (`UserService`, `ScoreService`, `ChallengeService`, `EmailService` con Brevo HTTPS/SMTP y `OAuthService` con Google OAuth 2.0 + `state` anti-CSRF y verificación de `email_verified`). Ningún servicio depende de Express ni del driver `pg`.
- **Dominio puro:** [servidor/domain/](../servidor/domain/) encapsula reglas deterministas y reutilizables (`userRules.js`, `scoreRules.js`, `streaks.js`, `matchSession.js`) totalmente desacopladas de HTTP y BD.
- **Repositorios y esquema SQL:** [servidor/repositories/](../servidor/repositories/) ofrece implementaciones simétricas en memoria (`*.memory.js`) y PostgreSQL (`*.pg.js`) respaldadas por [servidor/sql/schema.sql](../servidor/sql/schema.sql).

## Cliente (`cliente/`)

- **Estructura y estilos:** [cliente/index.html](../cliente/index.html) y [cliente/css/](../cliente/css/) (`styles.css`, `universe.css`). No contienen scripts en línea ni enlaces directos a rutas `/api/...` (estrictamente compatibles con CSP `scriptSrc: ['self']`).
- **Comunicación HTTP centralizada:** [cliente/js/api/apiClient.js](../cliente/js/api/apiClient.js) es el único archivo de `cliente/` autorizado a invocar `fetch` o conocer prefijos `/api/*`, gestionando automáticamente cookies `credentials: 'include'` y el token `X-CSRF-Token`.
- **Vistas modulares:** [cliente/js/ui/](../cliente/js/ui/) separa estado (`state.js`), utilidades DOM (`dom.js`), enrutador SPA (`router.js`) y vistas (`homeView.js`, `authView.js`, `rankingView.js`, `profileView.js`, `adminView.js`, `gameOverlayView.js`, `gameView.js`, `heroDemo.js`, `main.js`).
- **Motor del juego 2.5D:** [cliente/js/game/](../cliente/js/game/) implementa el raycaster Canvas 2D, modelos voxel, armas, retratos y RNG determinista para el desafío diario sin dependencias directas con el servidor.

## Frontera exacta e invariantes verificadas

El navegador cruza la frontera exclusivamente mediante peticiones HTTP JSON a `/api/...` desde `cliente/js/api/apiClient.js` con cookie de sesión `hellfall.sid` (`HttpOnly`, `SameSite=Lax`) y cabecera `X-CSRF-Token` en operaciones mutables.

Las siguientes fronteras se verifican automáticamente en [tests/architecture.test.js](../tests/architecture.test.js) y [tests/security.test.js](../tests/security.test.js):
1. Ningún archivo de `cliente/` importa módulos de `servidor/` ni usa `fetch` o URLs `/api/` fuera de `cliente/js/api/apiClient.js`.
2. Ningún archivo de `servidor/` importa código JavaScript de `cliente/` (solo se sirve estáticamente en `servidor/app.js`).
3. `servidor/api/` nunca importa `servidor/repositories/`, `pg` ni ejecuta `fetch` directo.
4. `servidor/services/` y `servidor/domain/` nunca importan `express` ni `pg`.
5. El índice de Git no contiene archivos `.env` reales, bases de datos locales ni claves privadas.

## Endpoints de la API

| Método | Ruta | Acceso | Propósito |
|---|---|---|---|
| `GET` | `/api/health` | Público | Comprobación de salud del servicio (`Dockerfile HEALTHCHECK` y monitorización) |
| `GET` | `/api/auth/csrf` | Público | Emitir token CSRF asociado a la sesión |
| `POST` | `/api/auth/register` | CSRF | Alta local (activa o pendiente de confirmación por correo) |
| `GET` | `/api/auth/confirm?token=...` | Público | Activar cuenta pendiente mediante token HMAC de 24 h |
| `POST` | `/api/auth/login` | CSRF | Inicio de sesión local con hash `bcryptjs` |
| `GET` | `/api/auth/google` | Público | Redirección a Google OAuth 2.0 con parámetro `state` en sesión |
| `GET` | `/api/auth/google/callback` | Público | Validación `state` + intercambio de código Google y apertura de sesión |
| `GET` | `/api/auth/me` | Sesión | Usuario autenticado (`publicUser`) y token CSRF vigente |
| `POST` | `/api/auth/logout` | Sesión + CSRF | Destrucción de sesión en servidor y limpieza de cookie |
| `GET` | `/api/users` | Admin | Listado de usuarios sin `passwordHash` |
| `PATCH` | `/api/users/me/nickname` | Sesión + CSRF | Actualización del nickname público del usuario |
| `GET` | `/api/users/:id/active` | Admin | Comprobación de si una cuenta sigue activa |
| `DELETE` | `/api/users/:id` | Sesión + CSRF | Borrado lógico (`status = 'deleted'`) por admin o propio usuario |
| `GET` | `/api/scores/top` | Público / Sesión | Ranking comunitario filtrable (`period`, `dailyOnly`, `limit`) sin correos |
| `GET` | `/api/scores/stats` | Público | Estadísticas agregadas globales de la comunidad |
| `GET` | `/api/scores/mine` | Sesión | Historial personal ordenado por puntuación |
| `GET` | `/api/scores/mine/stats` | Sesión | Estadísticas personales, rachas (`Europe/Madrid`) y últimas 10 partidas |
| `POST` | `/api/scores/session` | Sesión + CSRF | Emisión de `matchToken` HMAC de un solo uso al empezar partida |
| `POST` | `/api/scores` | Sesión + CSRF | Recálculo de puntos en servidor, verosimilitud, `matchToken` y guardado |
| `GET` | `/api/challenge/today` | Público | Fecha y semilla HMAC diaria del desafío compartido |
| `POST` | `/api/prueba/dominio` | Público | Verificación auxiliar de dominios permitidos (`ALLOWED_DOMAINS`) |

## Despliegue y variables de entorno

- **Servicio en producción:** Render (<https://hellfall-game.onrender.com>) con despliegue continuo conectado a `main` y base de datos PostgreSQL persistente.
- **Contenedor:** [Dockerfile](../Dockerfile) instala dependencias de producción con `npm ci --omit=dev`, copia únicamente `cliente/` y `servidor/`, y expone un `HEALTHCHECK` sobre `/api/health`.
- **Variables de entorno:** `NODE_ENV`, `PORT`, `SESSION_SECRET`, `DATABASE_URL`, `PGSSL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `LOG_LEVEL`, `MAX_SCORE_KILLS`, `ALLOWED_DOMAINS`, `REQUIRE_EMAIL_CONFIRMATION`, `APP_BASE_URL`, `BREVO_API_KEY`, `SMTP_*`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` (ver `.env.example`).
