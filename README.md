# HELLFALL: Pixel Siege

Aplicación web FPS retro en primera persona (*raycasting* 2.5D procedural en Canvas), organizada mediante una **arquitectura estricta por capas** (frontend modular + backend REST por capas + PostgreSQL), con gestión de cuentas, verificación por correo, Google OAuth 2.0, desafío diario determinista, ranking comunitario por nickname, estadísticas personales con rachas y pruebas automatizadas con CI/CD.

## URL de la aplicación desplegada

- **Producción (Render):** [https://hellfall-game.onrender.com](https://hellfall-game.onrender.com)

## Documentación técnica y requisitos

- **[Requisitos funcionales y estado (RF/RNF Sprints 1–3)](docs/REQUISITOS-SPRINTS.md):** tabla completa con identificador (`RF-01`..`RF-17`, `RNF-01`..`RNF-07`), reglas, estado (`Hecho`) y trazabilidad a código y tests.
- **[Decisiones de diseño y arquitectura (ADR)](docs/DECISIONES-DE-DISENO.md):** justificación de cada decisión clave, alternativas comparadas y consecuencias (qué se gana y qué se pierde).
- **[Mapa de PBIs e hitos](docs/PBI-MAP.md)** y **[Guía paso a paso](docs/GUIA-PASO-A-PASO.md)**.

## Qué permite hacer la aplicación (Sprints 1–3)

1. **Portal público Universo SLAYER (`#home`, `#lore`, `#guide`, `#ranking`, `#legal`):** conocer la historia, controles, bestiario, desafío del día (con cuenta atrás a medianoche de España y Top 3 diario), estadísticas globales y ranking comunitario filtrable por periodo (`Hoy`, `Semana`, `Histórico`) sin exponer correos.
2. **Cuentas, roles y sesión segura:** registro local (con confirmación opcional por correo mediante Brevo), inicio de sesión local o con Google OAuth 2.0, persistencia de sesión entre recargas, cierre de sesión, edición de `nickname` y panel **Mi Cuenta** (borrado lógico propio y gráfica **MI PROGRESIÓN** con rachas en horario `Europe/Madrid`).
3. **Panel de administración (`admin`):** listado de usuarios con correo, rol y estado (`GET /api/users`), consulta de cuenta activa y baja lógica de cuentas.
4. **Juego FPS en navegador (`#game`):** 10 sectores temáticos, 7 armas + granada EMP `[G]`, altares roguelite, mercader y jefes. Al iniciar partida el cliente solicita un `matchToken` firmado al servidor (`POST /api/scores/session`) y al terminar envía el resultado (`POST /api/scores`) para validarlo en el servidor junto con el `nickname`.

## Tecnologías elegidas

- **Node.js 22 + Express:** proporciona un servidor HTTP ligero y modular en JavaScript que comparte lenguaje con el cliente y permite separar rutas, middlewares y servicios con claridad.
- **HTML5, CSS y módulos ES nativos (`public/`):** evita herramientas de compilación o frameworks pesados para servir vistas y Canvas 2D directamente desde el mismo origen bajo una CSP estricta.
- **Canvas 2D procedural (`public/js/game/`):** permite renderizar el motor *raycasting* 2.5D y los sprites voxel a 60 fps en cualquier navegador sin activos externos ni WebGL.
- **PostgreSQL + `pg`:** garantiza persistencia relacional real e índices compuestos en producción, manteniendo un repositorio equivalente en memoria para pruebas rápidas.
- **`express-session` + `connect-pg-simple`:** almacena las sesiones en servidor (y en PostgreSQL en producción) permitiendo revocación inmediata e integración directa con protección CSRF.
- **`bcryptjs`:** cifra las contraseñas con sal y factor de coste configurable evitando guardar credenciales en claro o con cifrado reversible.
- **Helmet + CSRF sincronizado:** endurece cabeceras HTTP (`Content-Security-Policy` sin scripts en línea) y protege las peticiones mutables frente a falsificación entre sitios.
- **Pino:** genera registros JSON estructurados de eventos de seguridad y dominio (altas, accesos, bajas y puntuaciones) fáciles de inspeccionar en consola y nube.
- **Brevo (API HTTPS v3 / SMTP 2525) + Google OAuth 2.0:** permite verificar cuentas por correo evitando bloqueos SMTP en PaaS gratuitos y ofrecer acceso federado sin almacenar contraseñas externas.
- **Vitest + Supertest:** ejecuta pruebas unitarias, de repositorios, fronteras de arquitectura y API HTTP con un solo comando sin requerir levantar servidores ni BD externos.
- **Docker + GitHub Actions:** estandariza el arranque local con PostgreSQL y automatiza la ejecución de la suite de pruebas en cada pull request y push a `main`.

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
- **Acceso como administrador:** al arrancar, `src/server.js` lee las variables de entorno `ADMIN_EMAIL` y `ADMIN_PASSWORD` y crea o promociona automáticamente la cuenta administradora en base de datos o en memoria. Nunca se publican credenciales reales en el repositorio; para la evaluación se entregan aparte o se fijan en `.env`.

## Pruebas automatizadas

Un único comando ejecuta todas las pruebas unitarias, de integración HTTP y de fronteras arquitectónicas:

```bash
npm test
```

Durante el desarrollo en modo observador:

```bash
npm run test:watch
```

El CI de GitHub (`.github/workflows/ci.yml`) ejecuta `npm install` y `npm test` en cada pull request y cada push a `main`.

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

## Arquitectura obligatoria en capas

```text
Navegador (misma procedencia servida por Express)
  ├── public/index.html + public/css/                  (estructura visual y estilos; sin URLs /api/)
  ├── public/js/ui/                                    (presentación modular por vista y router SPA; nunca hace fetch)
  │     ├── main.js, router.js, state.js, dom.js
  │     └── homeView.js, authView.js, rankingView.js, profileView.js, adminView.js, gameOverlayView.js, gameView.js
  ├── public/js/api/apiClient.js                       (único módulo cliente que conoce fetch y rutas /api/*)
  └── public/js/game/{game,weapons,voxels,portrait,fireMenu,rng}.js (motor raycasting 2.5D en Canvas)
                         │ HTTP / JSON + X-CSRF-Token + Cookie hellfall.sid
                         ▼
src/api/ + src/middleware/                             (adaptadores HTTP delgados, auth/rol y CSRF; sin reglas ni SQL)
                         │
                         ▼
src/services/                                          (casos de uso: UserService, ScoreService, OAuthService, EmailService, ChallengeService)
                         │
                         ▼
src/domain/                                            (reglas puras: scoreRules, streaks, matchSession, userRules)
                         │
                         ▼
src/repositories/                                      (puertos intercambiables de persistencia)
             ┌───────────┴───────────┐
             ▼                       ▼
   userRepository.memory.js   userRepository.pg.js
   scoreRepository.memory.js  scoreRepository.pg.js
                                     ▼
                              PostgreSQL (`sql/schema.sql`)
```

Invariante verificada automáticamente en `tests/architecture.test.js`: los servicios (`src/services/`) no importan Express ni `pg`, las rutas (`src/api/`) no contienen lógica de negocio ni consultas SQL, y ninguna vista de `public/` realiza llamadas `fetch` fuera de `public/js/api/apiClient.js`.

## Rutas de API

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| `GET` | `/api/health` | Público | Estado del servicio |
| `GET` | `/api/auth/csrf` | Público | Emitir token CSRF de sesión |
| `POST` | `/api/auth/register` | CSRF | Crear cuenta local (activa o pendiente de confirmación por correo) |
| `GET` | `/api/auth/confirm?token=...` | Público | Confirmar cuenta por correo e iniciar sesión |
| `POST` | `/api/auth/login` | CSRF | Autenticación local con hash bcrypt |
| `GET` | `/api/auth/google` | Público | Iniciar flujo OAuth 2.0 con Google (`OAuthService`) |
| `GET` | `/api/auth/google/callback` | Público | Callback OAuth 2.0 y creación/recuperación de sesión |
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

- `src/`: backend en capas (`app.js`, `server.js`, `api/`, `services/`, `domain/`, `repositories/`, `middleware/`, `config/`, `utils/`).
- `public/`: frontend modular (`index.html`, `css/`, `js/api/`, `js/ui/`, `js/game/`).
- `tests/`: pruebas unitarias, HTTP y de fronteras arquitectónicas con Vitest y Supertest (`architecture`, `api`, `scoreService`, `scoreRepository`, `personalStats`, `userService`, `challenge`, `semilla`, `variante3`, `gameControls`).
- `docs/`: requisitos con estado ([REQUISITOS-SPRINTS.md](docs/REQUISITOS-SPRINTS.md)), decisiones de diseño ([DECISIONES-DE-DISENO.md](docs/DECISIONES-DE-DISENO.md)), mapa de PBIs ([PBI-MAP.md](docs/PBI-MAP.md)), guía ([GUIA-PASO-A-PASO.md](docs/GUIA-PASO-A-PASO.md)) y memoria Sprint 2 ([Sprint-2-HELLFALL.pdf](docs/Sprint-2-HELLFALL.pdf)).
- `sql/`: esquema idempotente e índices de PostgreSQL (`sql/schema.sql`).
