# HELLFALL: Pixel Siege

Aplicación web FPS retro en primera persona (*raycasting* 2.5D procedural en Canvas), organizada mediante una **arquitectura cliente-servidor explícita y estricta por capas** (`cliente/` ↔ `servidor/` + PostgreSQL), con gestión de cuentas, verificación por correo, Google OAuth 2.0 (con `state` anti-CSRF), desafío diario determinista, ranking comunitario por nickname, estadísticas personales con rachas y pruebas automatizadas con CI/CD.

## URL de la aplicación desplegada

- **Producción (Render):** [https://hellfall-game.onrender.com](https://hellfall-game.onrender.com)

## Documentación técnica y seguimiento por sprints

- **[Índice documental](docs/index.md):** punto de entrada al bundle documental del proyecto.
- **[Arquitectura (`cliente/` ↔ `servidor/`)](docs/arquitectura.md):** separación física, capas internas, frontera HTTP, endpoints y despliegue.
- **[Sprint 1](docs/sprint-1.md)** y **[Sprint 2 (incluye anotación de cambios por mejora de arquitectura)](docs/sprint-2.md)** + memoria original **[Sprint-2-HELLFALL.pdf](docs/Sprint-2-HELLFALL.pdf)**.
- **[Requisitos funcionales y estado (RF/RNF Sprints 1–3)](docs/REQUISITOS-SPRINTS.md):** tabla completa con identificador (`RF-01`..`RF-17`, `RNF-01`..`RNF-07`), reglas, estado (`Hecho`) y trazabilidad a código y tests.
- **[Decisiones de diseño y arquitectura (ADR-01..ADR-09)](docs/DECISIONES-DE-DISENO.md)**, **[Procesos y CI/CD](docs/procesos.md)**, **[Log cronológico](docs/log.md)**, **[Mapa de PBIs](docs/PBI-MAP.md)** y **[Guía paso a paso](docs/GUIA-PASO-A-PASO.md)**.

## Qué permite hacer la aplicación (Sprints 1–3)

1. **Portal público Universo SLAYER (`#home`, `#lore`, `#guide`, `#ranking`, `#legal`):** conocer la historia, controles, bestiario, desafío del día (con cuenta atrás a medianoche de España y Top 3 diario), estadísticas globales y ranking comunitario filtrable por periodo (`Hoy`, `Semana`, `Histórico`) sin exponer correos.
2. **Cuentas, roles y sesión segura:** registro local (con confirmación opcional por correo mediante Brevo), inicio de sesión local o con Google OAuth 2.0 (con validación `state` anti-CSRF y verificación de correo), persistencia de sesión entre recargas, cierre de sesión, edición de `nickname` y panel **Mi Cuenta** (borrado lógico propio y gráfica **MI PROGRESIÓN** con rachas en horario `Europe/Madrid`).
3. **Panel de administración (`admin`):** listado de usuarios con correo, rol y estado (`GET /api/users`), consulta de cuenta activa y baja lógica de cuentas.
4. **Juego FPS en navegador (`#game`):** 10 sectores temáticos, 7 armas + granada EMP `[G]`, altares roguelite, mercader y jefes. Al iniciar partida el cliente solicita un `matchToken` firmado al servidor (`POST /api/scores/session`) y al terminar envía el resultado (`POST /api/scores`) para validarlo en el servidor junto con el `nickname`.

## Tecnologías elegidas

- **Node.js 22 + Express (`servidor/`):** servidor HTTP ligero y modular en JavaScript que separa claramente rutas, middlewares, servicios, dominio y repositorios.
- **HTML5, CSS y módulos ES nativos (`cliente/`):** evita herramientas de compilación o frameworks pesados para servir vistas y Canvas 2D directamente desde el mismo origen bajo una CSP estricta.
- **Canvas 2D procedural (`cliente/js/game/`):** renderiza el motor *raycasting* 2.5D y los sprites voxel a 60 fps en cualquier navegador sin activos externos ni WebGL.
- **PostgreSQL + `pg` (`servidor/sql/schema.sql`):** persistencia relacional real e índices compuestos en producción con conexión resiliente mediante reintentos (`servidor/config/database.js`), manteniendo un repositorio equivalente en memoria para pruebas rápidas.
- **`express-session` + `connect-pg-simple`:** sesiones en servidor (y en PostgreSQL en producción) permitiendo revocación inmediata e integración directa con protección CSRF.
- **`bcryptjs`:** hash seguro de contraseñas con sal y factor de coste configurable.
- **Helmet + CSRF sincronizado + OAuth `state`:** cabeceras HTTP endurecidas (`Content-Security-Policy` sin scripts en línea) y protección frente a CSRF en peticiones mutables y callback OAuth.
- **Pino:** registros JSON estructurados de seguridad, dominio y auditoría HTTP (`servidor/middleware/requestLogger.js`).
- **Brevo (API HTTPS v3 / SMTP 2525) + Google OAuth 2.0:** verificación por correo sin bloqueos SMTP en PaaS gratuitos y acceso federado seguro.
- **Vitest + Supertest:** pruebas unitarias, de repositorios, fronteras de arquitectura, seguridad del índice Git, resiliencia de BD y API HTTP con un único comando.
- **Docker + GitHub Actions:** arranque local estandarizado con PostgreSQL (`HEALTHCHECK` en `Dockerfile`) e integración continua con `npm ci` + `npm run check`.

## Requisitos previos

- Node.js 20 o 22 (recomendado Node.js 22) y npm.
- Docker Desktop (opcional, recomendado para ejecutar PostgreSQL localmente con Compose).

## Ejecución en local

### Opción A: Modo rápido con PostgreSQL en Docker

1. Copia `.env.example` a `.env` y define tus valores locales (`SESSION_SECRET`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` de al menos 12 caracteres).
2. Arranca aplicación y PostgreSQL:

   ```bash
   docker compose up --build
   ```

3. Abre `http://localhost:8080`. Compose conserva los datos en el volumen `hellfall_pg_data` (detener con `docker compose down`; reiniciar volumen con `docker compose down -v`).

### Opción B: Arranque directo con Node.js (modo memoria si no se define `DATABASE_URL`)

```bash
npm install
npm start
```

- En modo desarrollo con recarga automática: `npm run dev`.
- **Acceso como administrador:** al arrancar, `servidor/server.js` lee las variables de entorno `ADMIN_EMAIL` y `ADMIN_PASSWORD` y crea o promociona automáticamente la cuenta administradora en base de datos o en memoria. Nunca se publican credenciales reales en el repositorio (`tests/security.test.js` verifica que `.env` nunca esté versionado en Git).

## Pruebas automatizadas

Un único comando ejecuta todas las pruebas unitarias, de integración HTTP, fronteras arquitectónicas, seguridad y resiliencia de BD:

```bash
npm test
```

Para comprobar además la sintaxis de los puntos de entrada de `servidor/` y `cliente/` (lo que ejecuta el CI):

```bash
npm run check
```

Durante el desarrollo en modo observador:

```bash
npm run test:watch
```

El CI de GitHub (`.github/workflows/ci.yml`) ejecuta `npm ci` y `npm run check` en cada pull request y cada push a `main`. Tanto el CI como Docker instalan las versiones fijadas en `package-lock.json`.

## Variables de entorno necesarias

Solo nombres de variables (definir valores reales únicamente en `.env` o en el panel del proveedor cloud; plantilla en `.env.example`):

| Variable | Uso |
|---|---|
| `NODE_ENV` | Entorno de ejecución (`development`, `test` o `production`; activa cookies `secure` y `trust proxy` en producción) |
| `PORT` | Puerto HTTP del servidor (por defecto `8080`) |
| `SESSION_SECRET` | Secreto obligatorio para firmar cookies de sesión, desafío diario y `matchToken` |
| `DATABASE_URL` | Cadena de conexión PostgreSQL (si se omite en desarrollo, usa repositorios en memoria) |
| `PGSSL` | Modo SSL para PostgreSQL (`require` o `disable`) |
| `ADMIN_EMAIL` | Correo de la cuenta administradora inicial |
| `ADMIN_PASSWORD` | Contraseña inicial del administrador (mínimo 12 caracteres) |
| `LOG_LEVEL` | Nivel de logs estructurados de Pino (`info`, `warn`, `debug`, `silent`) |
| `MAX_SCORE_KILLS` | Tope máximo configurable de bajas aceptadas (`100000` por defecto, hasta `500000`) |
| `ALLOWED_DOMAINS` | Lista separada por comas de dominios de correo permitidos en registro (opcional) |
| `REQUIRE_EMAIL_CONFIRMATION` | Activa confirmación obligatoria por correo (`true`/`false`) |
| `APP_BASE_URL` | URL pública base para construir los enlaces de confirmación por correo |
| `BREVO_API_KEY` | Clave API HTTPS v3 de Brevo para envío transaccional de confirmaciones |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Configuración SMTP de respaldo y remitente del correo |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Credenciales y URI de retorno para Google OAuth 2.0 |

## Arquitectura cliente-servidor en capas

```text
cliente/ (Navegador, servido estáticamente por Express desde la misma procedencia)
  ├── index.html + css/                                (estructura visual y estilos; sin URLs /api/)
  ├── js/ui/                                           (presentación modular por vista y router SPA; nunca hace fetch)
  │     ├── main.js, router.js, state.js, dom.js
  │     └── homeView.js, authView.js, rankingView.js, profileView.js, adminView.js, gameOverlayView.js, gameView.js
  ├── js/api/apiClient.js                              (único módulo cliente que conoce fetch y rutas /api/*)
  └── js/game/{game,weapons,voxels,portrait,fireMenu,rng}.js (motor raycasting 2.5D en Canvas)
                         │ HTTP / JSON + X-CSRF-Token + Cookie hellfall.sid
                         ▼
servidor/
  ├── server.js + app.js + config/{env,logger,database}.js (composición, reintentos BD y Helmet/CSP)
  ├── api/ + middleware/{auth,csrf,requestLogger}.js   (adaptadores HTTP delgados, auth/rol, CSRF y auditoría)
  │                      │
  │                      ▼
  ├── services/                                        (UserService, ScoreService, OAuthService, EmailService, ChallengeService)
  │                      │
  │                      ▼
  ├── domain/                                          (reglas puras: scoreRules, streaks, matchSession, userRules)
  │                      │
  │                      ▼
  ├── repositories/                                    (puertos intercambiables de persistencia)
  │          ┌───────────┴───────────┐
  │          ▼                       ▼
  │  *.memory.js                  *.pg.js
  │                                  ▼
  └── sql/schema.sql ─────────► PostgreSQL
```

Invariantes verificadas automáticamente en `tests/architecture.test.js` y `tests/security.test.js`: `cliente/` nunca importa nada de `servidor/` ni usa `fetch` fuera de `cliente/js/api/apiClient.js`; `servidor/services/` y `servidor/domain/` no importan Express ni `pg`; `servidor/api/` no contiene lógica de negocio ni consultas SQL; y ningún secreto `.env` está versionado en Git.

## Rutas de API

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| `GET` | `/api/health` | Público | Estado del servicio |
| `GET` | `/api/auth/csrf` | Público | Emitir token CSRF de sesión |
| `POST` | `/api/auth/register` | CSRF | Crear cuenta local (activa o pendiente de confirmación por correo) |
| `GET` | `/api/auth/confirm?token=...` | Público | Confirmar cuenta por correo e iniciar sesión |
| `POST` | `/api/auth/login` | CSRF | Autenticación local con hash bcrypt |
| `GET` | `/api/auth/google` | Público | Iniciar flujo OAuth 2.0 con Google (`OAuthService` + `state` en sesión) |
| `GET` | `/api/auth/google/callback` | Público | Validar `state`, intercambiar código OAuth 2.0 y abrir sesión |
| `GET` | `/api/auth/me` | Sesión | Usuario autenticado (`publicUser`) y token CSRF |
| `POST` | `/api/auth/logout` | Sesión + CSRF | Destruir sesión en servidor y limpiar cookie |
| `GET` | `/api/users` | Administrador | Listar usuarios sin `passwordHash` |
| `PATCH` | `/api/users/me/nickname` | Sesión + CSRF | Actualizar nickname público del usuario |
| `GET` | `/api/users/:id/active` | Administrador | Consultar si una cuenta está activa |
| `DELETE` | `/api/users/:id` | Sesión + CSRF | Borrado lógico (`status = 'deleted'`) por admin o propio usuario |
| `GET` | `/api/scores/top?limit=10` | Público / Sesión | Ranking comunitario filtrable (`period=day\|week\|all`, `dailyOnly`), excluye 0 pts y calcula `viewerRank` |
| `GET` | `/api/scores/stats` | Público | Estadísticas globales de la comunidad |
| `GET` | `/api/scores/mine` | Sesión | Historial personal ordenado por puntuación |
| `GET` | `/api/scores/mine/stats` | Sesión | Estadísticas personales, rachas (`Europe/Madrid`) y últimas 10 partidas |
| `POST` | `/api/scores/session` | Sesión + CSRF | Emitir `matchToken` HMAC de un solo uso al iniciar partida |
| `POST` | `/api/scores` | Sesión + CSRF | Validar verosimilitud, `matchToken` y `dailyChallenge`, y guardar puntuación |
| `GET` | `/api/challenge/today` | Público | Fecha y semilla determinista del desafío diario |
| `POST` | `/api/prueba/dominio` | Público | Comprobación auxiliar de dominios permitidos (`ALLOWED_DOMAINS`) |

## Estructura del proyecto

- `cliente/`: frontend modular separado físicamente del servidor (`index.html`, `css/`, `js/api/`, `js/ui/`, `js/game/`).
- `servidor/`: backend completo en capas y persistencia (`server.js`, `app.js`, `api/`, `middleware/`, `services/`, `domain/`, `repositories/`, `config/`, `sql/schema.sql`, `utils/`).
- `tests/`: 13 suites de pruebas unitarias, HTTP, arquitectura, seguridad y BD con Vitest y Supertest (`architecture`, `security`, `database`, `api`, `nickname`, `scoreService`, `scoreRepository`, `personalStats`, `userService`, `challenge`, `semilla`, `variante3`, `gameControls`).
- `docs/`: bundle documental completo ([index.md](docs/index.md), [arquitectura.md](docs/arquitectura.md), [sprint-1.md](docs/sprint-1.md), [sprint-2.md](docs/sprint-2.md), [Sprint-2-HELLFALL.pdf](docs/Sprint-2-HELLFALL.pdf), [REQUISITOS-SPRINTS.md](docs/REQUISITOS-SPRINTS.md), [DECISIONES-DE-DISENO.md](docs/DECISIONES-DE-DISENO.md), [procesos.md](docs/procesos.md), [log.md](docs/log.md), [PBI-MAP.md](docs/PBI-MAP.md), [GUIA-PASO-A-PASO.md](docs/GUIA-PASO-A-PASO.md)).
