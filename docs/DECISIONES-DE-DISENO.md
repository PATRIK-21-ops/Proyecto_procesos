# Decisiones de Diseño y Arquitectura — HELLFALL

Este documento registra las principales decisiones técnicas tomadas durante los Sprints 1, 2 y 3, explicando **qué se decidió**, **por qué**, **qué alternativas se evaluaron** y **qué se gana o se pierde** con cada elección.

---

## ADR-01 · Arquitectura por capas con repositorios intercambiables (`Memory` / `PostgreSQL`)
- **Qué se decidió:** Organizar el backend (`servidor/`) en cuatro capas con fronteras estrictas: **API HTTP** (`servidor/api/`), **Servicios de aplicación** (`servidor/services/`), **Reglas puras de dominio** (`servidor/domain/`) y **Repositorios** (`servidor/repositories/*.memory.js` y `*.pg.js`). La implementación concreta se inyecta por constructor en `servidor/server.js` según exista o no `DATABASE_URL`.
- **Alternativas descartadas:**
  - *ORM completo (Prisma/Sequelize/TypeORM):* añadía generación de clientes, migraciones acopladas y dependencias pesadas para un esquema de 3 tablas.
  - *Consultas SQL directas dentro de los controladores o servicios:* acoplaba las reglas de negocio al driver `pg` e impedía probar la lógica sin levantar una base de datos real.
- **Consecuencias (qué se gana y qué se pierde):**
  - *Se gana:* tests unitarios y de integración en milisegundos contra memoria manteniendo la misma interfaz pública que PostgreSQL, total independencia de SQL frente a reglas de negocio (`servidor/domain/*`) y cumplimiento estricto de las invariantes del proyecto.
  - *Se pierde:* necesidad de mantener alineadas las dos implementaciones (`*.memory.js` y `*.pg.js`) cuando cambian las consultas o reglas de ordenación (mitigado con `tests/scoreRepository.test.js` y `tests/personalStats.test.js`).

## ADR-02 · Subconsulta `SELECT DISTINCT ON (u.id)` para el ranking global
- **Qué se decidió:** En [scoreRepository.pg.js](../servidor/repositories/scoreRepository.pg.js), `top()` elige primero la única mejor partida de cada jugador mediante `SELECT DISTINCT ON (u.id) ... ORDER BY u.id, s.points DESC, s.duration_ms ASC, s.created_at ASC, s.id ASC` y ordena después la tabla resultante por `best.points DESC, best.duration_ms ASC, best.created_at ASC`. En memoria se replica con un único comparador compartido `compareScores`.
- **Alternativas descartadas:**
  - *`GROUP BY u.id` con agregados `MAX(s.points)`, `MIN(s.duration_ms)` y `ARRAY_AGG`:* provocaba inconsistencias reales cuando un jugador tenía una partida de 5000 pts en 300 s y otra de 3000 pts en 20 s, ordenándole con la duración mínima (`20 s`) de la partida peor mientras mostraba los datos de la mejor.
  - *Window functions (`ROW_NUMBER() OVER (PARTITION BY u.id ...)`):* igualmente válida en SQL estándar, pero algo más verbosa que `DISTINCT ON` en PostgreSQL.
- **Consecuencias:**
  - *Se gana:* garantía de que `points`, `kills`, `sector`, `duration_ms`, `created_at` y `nickname` pertenecen siempre a la misma fila ganadora.
  - *Se pierde:* `DISTINCT ON` es una extensión específica de PostgreSQL (si se migrase a otro motor SQL como MySQL habría que reescribir esa subconsulta con `ROW_NUMBER()`).

## ADR-03 · Motor 2.5D en cliente con validación de verosimilitud y `matchToken` en servidor
- **Qué se decidió:** Mantener la simulación del raycaster Canvas 2D a 60 fps en el navegador (`cliente/js/game/`), calcular siempre la puntuación final en el servidor (`kills * 100 + bonusPoints`), verificar límites físicos verosímiles (`validateScorePlausibility` en [scoreRules.js](../servidor/domain/scoreRules.js)), exigir en producción un `matchToken` firmado de un solo uso (`POST /api/scores/session`, [matchSession.js](../servidor/domain/matchSession.js)) y etiquetar explícitamente el ranking en la UI como **Ranking comunitario**.
- **Alternativas descartadas:**
  - *Servidor autoritativo de juego en Node.js con envío de cada tick/input:* duplicaría el motor de colisiones, raycasting y generación de sectores en el backend, desbordando CPU/latencia en una capa gratuita cloud.
  - *Confiar solo en rangos amplios (`0 <= kills <= 100000`):* permitía falsificar `50000` bajas en `60 s` desde la consola del navegador sin jugar ni respetar la duración real.
- **Consecuencias:**
  - *Se gana:* experiencia fluida sin latencia en el juego y bloqueo efectivo en servidor de peticiones manipuladas triviales (`IMPLAUSIBLE_SCORE`, `MATCH_TOKEN_REQUIRED`, `MATCH_TOKEN_REPLAYED`, `MATCH_MODE_MISMATCH`).
  - *Se pierde:* al ejecutarse la física en el cliente, la protección frena manipulaciones directas de API pero no equivale a un sistema antitrampas competitivo con simulación autoritativa en servidor (documentado honestamente en UI y código).

## ADR-04 · Sesiones de servidor en PostgreSQL + token CSRF en sesión (en lugar de JWT)
- **Qué se decidió:** Gestionar la autenticación mediante `express-session` respaldado por `connect-pg-simple` (cuando hay BD), cookie `HttpOnly` / `SameSite=Lax` y token CSRF validado con `timingSafeEqual` en peticiones mutables ([csrf.js](../servidor/middleware/csrf.js)).
- **Alternativas descartadas:**
  - *JWT en `localStorage` o cookie sin estado:* expone el token a XSS si se guarda en `localStorage` y dificulta invalidar inmediatamente la sesión cuando se elimina una cuenta (`status = 'deleted'`) o se cierra sesión.
- **Consecuencias:**
  - *Se gana:* revocación inmediata en `requireAuth`, protección CSRF integrada y ausencia total de credenciales accesibles desde JavaScript en el cliente.
  - *Se pierde:* requiere almacenamiento compartido de sesiones en PostgreSQL si se escalase horizontalmente a varias réplicas (ya resuelto mediante `connect-pg-simple`).

## ADR-05 · Google OAuth en `OAuthService` (con `state` anti-CSRF) y correo vía API HTTPS de Brevo
- **Qué se decidió:**
  1. Extraer la lógica externa de Google OAuth 2.0 desde `servidor/api/authRoutes.js` hacia [oauthService.js](../servidor/services/oauthService.js), añadir generación/verificación de parámetro `state` en sesión con `timingSafeEqual` y rechazar correos no verificados (`email_verified === false`).
  2. Enviar correos de activación por la API HTTPS v3 de Brevo (puerto `443`) usando puerto SMTP `2525` IPv4 como respaldo ([emailService.js](../servidor/services/emailService.js)).
- **Alternativas descartadas:**
  - *SMTP directo en puertos 465/587:* en Render y otros PaaS gratuitos el tráfico SMTP saliente suele estar bloqueado o sufrir *timeouts* por IPv6.
  - *Llamadas `fetch` directas dentro de `authRoutes.js` sin `state`:* mezclaba protocolo OAuth con Express y dejaba expuesto el callback frente a *Login CSRF*.
- **Consecuencias:**
  - *Se gana:* entrega fiable de correos desde nube gratuita, capa API limpia/testeable mediante inyección de `fetchImpl` y cierre de *Login CSRF* en OAuth.
  - *Se pierde:* dependencia de proveedor externo (Brevo) en modo producción con confirmación obligatoria.

## ADR-06 · Desafío diario por semilla HMAC-SHA256 y verificación servidor-lado de `dailyChallenge`
- **Qué se decidió:** Derivar la semilla del día mediante HMAC-SHA256 sobre la fecha en zona `Europe/Madrid` ([challengeService.js](../servidor/services/challengeService.js)) y validar en `ScoreService._isTodayChallenge` que `{ date, seed }` coincida exactamente con `ChallengeService.today()` antes de marcar `isDaily = true`.
- **Alternativas descartadas:**
  - *Tabla de retos pre-generados en BD:* requería cron/seed previo para cada fecha futura.
  - *Aceptar el booleano `isDaily: true` desde el cliente:* permitía inflar artificialmente los contadores diarios y los marcadores en ámbar de la gráfica personal.
- **Consecuencias:**
  - *Se gana:* reproducibilidad determinista sin estado adicional en BD ni filtración de semillas futuras, y protección frente a manipulación del flag diario.
  - *Se pierde:* las semillas históricas dependen de mantener estable `SESSION_SECRET`.

## ADR-07 · Estadísticas personales en transacción `REPEATABLE READ READ ONLY` e índice compuesto
- **Qué se decidió:** Ejecutar `ScoreRepositoryPg.personalStats()` dentro de una transacción `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`, pre-agrupando los días jugados en horario `Europe/Madrid` con un CTE (`WITH per_day`) y apoyando las 10 partidas recientes en el índice `scores_user_created_idx (user_id, created_at DESC)` ([servidor/sql/schema.sql](../servidor/sql/schema.sql)).
- **Alternativas descartadas:**
  - *Tres `pool.query` independientes:* una inserción concurrente entre consultas podía dejar totales, días jugados y gráfica reciente desincronizados.
  - *Cargar todas las filas en Node.js:* crecería linealmente en memoria y latencia con historiales largos.
- **Consecuencias:**
  - *Se gana:* consistencia exacta en una sola foto transaccional y consulta acotada de partidas recientes sin ordenar el historial completo.
  - *Se pierde:* reserva una conexión del pool brevemente durante las dos consultas dentro de la transacción (compensado mediante `try/finally { client.release(); }`).

## ADR-08 · Frontend en módulos ES nativos por dominio sin URLs `/api/` en vistas
- **Qué se decidió:** Dividir el antiguo monolito `main.js` (~1080 líneas) en módulos pequeños por responsabilidad dentro de `cliente/js/ui/` (`dom.js`, `state.js`, `router.js`, `homeView.js`, `rankingView.js`, `profileView.js`, `adminView.js`, `authView.js`, `gameOverlayView.js`, `gameView.js` y `main.js`), concentrando todas las llamadas `fetch` y rutas `/api/...` (incluido OAuth `startGoogleOAuth`) exclusivamente en [apiClient.js](../cliente/js/api/apiClient.js).
- **Alternativas descartadas:**
  - *Introducir React/Vue + Vite/Webpack:* obligaría a un paso de build y dependencias npm adicionales en un proyecto que sirve archivos estáticos directos y un canvas 2D sin dependencias.
  - *Mantener toda la lógica UI en un único `main.js` y enlaces `<a href="/api/...">` en HTML:* empeoraba la legibilidad por tamaño de archivo y acoplaba el marcado HTML directamente a rutas de API.
- **Consecuencias:**
  - *Se gana:* cero herramientas de empaquetado, compatibilidad estricta con la CSP (`scriptSrc: ['self']`), separación limpia presentación/comunicación verificada por [architecture.test.js](../tests/architecture.test.js) y lectura ágil por vista.
  - *Se pierde:* en desarrollo local con navegador el cliente realiza varias peticiones pequeñas ES module (mitigado por caché HTTP en producción).

## ADR-09 · Separación raíz explícita `cliente/` ↔ `servidor/`, arranque resiliente de BD y auditoría/seguridad automática
- **Qué se decidió:** Reorganizar la raíz del repositorio para separar de forma visible e inequívoca el frontend en **`cliente/`** (antes `public/`) y el backend completo en **`servidor/`** (antes `src/` más `servidor/sql/schema.sql`), acompañándolo de:
  1. [servidor/config/database.js](../servidor/config/database.js) con reintentos exponenciales al conectar PostgreSQL en arranques fríos (Docker/Render).
  2. [servidor/middleware/requestLogger.js](../servidor/middleware/requestLogger.js) para auditar peticiones `/api/*` con latencia y estado HTTP en formato JSON Pino.
  3. [tests/security.test.js](../tests/security.test.js) para validar contra el índice de Git (`git ls-files`) que nunca se versionen `.env`, bases de datos locales ni claves privadas, junto con reglas de producción de `loadConfig`.
  4. `Dockerfile` endurecido (`npm ci --omit=dev`, copia selectiva de `cliente/` y `servidor/`, y `HEALTHCHECK` contra `/api/health`) y CI con `npm ci` + `npm run check`.
  5. Bundle documental unificado en `docs/` (`index.md`, `arquitectura.md`, `sprint-1.md`, `sprint-2.md`, `procesos.md`, `log.md`) con anotación expresa de los cambios realizados sobre el trabajo del Sprint 2.
- **Alternativas descartadas:**
  - *Mantener `public/`, `src/` y `sql/` dispersos en la raíz:* resultaba menos explícito al inspeccionar el repositorio para distinguir qué pertenece al cliente y qué al servidor, y dejaba el esquema SQL fuera de la carpeta del backend.
  - *Separar en dos paquetes npm/repositorios distintos:* sobredimensionado para un único servicio Express que sirve el cliente en la misma procedencia y se despliega en un solo contenedor.
- **Consecuencias:**
  - *Se gana:* lectura inmediata de la frontera cliente-servidor desde la raíz, verificación automatizada contra importaciones cruzadas (`tests/architecture.test.js`) y contra fuga de secretos (`tests/security.test.js`), mayor tolerancia a fallos en arranque cloud y trazabilidad documental clara del Sprint 2.
  - *Se pierde:* actualización puntual de rutas en `package.json`, `Dockerfile`, tests y documentos respecto al PDF histórico `Sprint-2-HELLFALL.pdf` (documentado explícitamente en [sprint-2.md](./sprint-2.md)).

## ADR-10 · Guardar una sola puntuación por partida y permitir reintentos del desafío

**Origen.** En la [issue #22](https://github.com/PATRIK-21-ops/Proyecto_procesos/issues/22), Laura mostró que el servidor podía aceptar dos veces una partida si olvidaba su identificador al reiniciarse o al superar las 5.000 entradas de la caché. La [PR #29](https://github.com/PATRIK-21-ops/Proyecto_procesos/pull/29) se integró el 10 de diciembre de 2026.

**Decisión.** El servidor guarda el identificador de partida (`jti`) junto con la puntuación. El [índice único de PostgreSQL](../servidor/sql/schema.sql) impide que dos envíos con el mismo identificador puntúen dos veces. El [repositorio](../servidor/repositories/scoreRepository.pg.js) guarda la puntuación y el cambio de apodo en la misma transacción. Si falla la escritura, el jugador puede reintentar el envío con el mismo token mientras siga vigente.

**Alternativas.** Ampliar la caché dejaría el mismo problema al reiniciar. En la [discusión #25](https://github.com/PATRIK-21-ops/Proyecto_procesos/discussions/25) también se planteó limitar el desafío a un intento diario por cuenta. Se mantienen los reintentos porque cada partida nueva tiene su propio identificador y el ranking ya selecciona la mejor marca de cada jugador para el periodo elegido (ADR-02).

**Comprobación y despliegue.** Las [pruebas con PostgreSQL](../tests/matchReplay.pg.test.js) cubren dos envíos simultáneos con apodos distintos. Solo se conserva una puntuación y el envío rechazado tampoco modifica el apodo. Las puntuaciones antiguas mantienen `jti` a `NULL`. El [procedimiento de primera migración](./procesos.md) requiere retirar las versiones antiguas y rotar el secreto de sesión antes de reabrir el acceso.
