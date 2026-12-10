---
type: Proceso
title: Flujo de trabajo, CI y despliegue continuo
description: Prácticas de GitHub Flow, pipeline de integración continua y operación en producción.
timestamp: 2026-12-09
---

## Flujo de trabajo (GitHub Flow)

- Cada incremento funcional o refactorización se desarrolla en una rama independiente creada desde la rama de trabajo correspondiente (por ejemplo `feat/hellfall-base`, `contenidoJuego`, `feature/desafio-diario`, `MEJORIAS`, `mejorasSprint3`, `mejorasArquitectura`, `arquitectura-cliente-servidor`) y se integra mediante Pull Request tras verificar las pruebas.
- Los secretos (`.env`) y ficheros locales nunca se suben al repositorio; esta regla está cubierta por `.gitignore` y comprobada automáticamente contra el índice de Git en [tests/security.test.js](../tests/security.test.js).

## Integración continua (CI)

[.github/workflows/ci.yml](../.github/workflows/ci.yml) se ejecuta automáticamente en cada `pull_request` y en cada `push` a `main`:
1. Configura Node.js 22 con caché de `npm`.
2. Instala dependencias reproducibles mediante `npm ci`.
3. Ejecuta `npm run check`, que comprueba la sintaxis de los puntos de entrada de `servidor/` y `cliente/` y corre la batería completa de pruebas automatizadas con Vitest y Supertest.

Las pruebas usan memoria y adaptadores simulados (correo, OAuth y DOM mínimo), además de un servicio PostgreSQL 17 aislado en CI. Las integraciones PostgreSQL crean su propio esquema y lo eliminan al terminar; no usan la base de producción. En local son opcionales si no se define `TEST_DATABASE_URL`, también con `CI=false`. Con `CI=true`, la ausencia de esa URL hace fallar la suite.

## Despliegue continuo (CD)

- **Plataforma:** Render (<https://hellfall-game.onrender.com>) conectado a la rama `main`.
- **Contenedor local / Docker:** `docker compose up --build` levanta PostgreSQL 16 + contenedor Node.js 22 con `HEALTHCHECK` sobre `/api/health` y volumen persistente `hellfall_pg_data`.
- **Arranque resiliente:** [servidor/config/database.js](../servidor/config/database.js) aplica reintentos con espera incremental si PostgreSQL aún está arrancando, evitando caídas prematuras en despliegue.

### Primera migración de los identificadores de partida (#22)

Esta migración requiere una ventana de mantenimiento. No debe hacerse mezclando versiones antiguas y nuevas que atiendan puntuaciones: las antiguas escriben `jti=NULL`, y el índice único permite varios NULL para conservar los históricos. El identificador de una partida ya puntuada por esas versiones no puede recuperarse.

El repositorio define un servicio Node en Docker Compose y arranca HTTP después de `await initPostgres(...)` en `servidor/server.js`. Eso no demuestra que producción tenga una sola instancia ni evita el solapamiento entre despliegues. La configuración de Render no está versionada aquí y [Render ofrece despliegues sin interrupción](https://render.com/docs/deploys#zero-downtime-deploys), por lo que no se debe asumir que la versión anterior ya está parada cuando la nueva aplica el esquema.

Procedimiento para el mantenedor, antes de integrar y desplegar:

1. Desactivar temporalmente el despliegue automático de Render y preparar una copia de seguridad de PostgreSQL. Ensayar la migración sobre una copia para dimensionar la ventana; las pruebas automatizadas no miden el tiempo con datos de producción.
2. Bloquear el tráfico de la aplicación mediante el control de mantenimiento del proveedor o del punto de entrada, incluyendo el acceso directo al servicio. Dejar terminar las peticiones en curso y detener todas las instancias antiguas. Mantener el bloqueo hasta completar las comprobaciones; no basta con ocultar el formulario ni con detener una única réplica.
3. Configurar un nuevo `SESSION_SECRET` aleatorio y compartido por todas las instancias nuevas. No conservar el anterior como secreto alternativo. Esto invalida los tokens aún vigentes que podrían haberse usado antes sin guardar su jti. También obliga a iniciar sesión de nuevo y cambia la semilla del desafío diario: avisar de que las partidas anteriores al corte deben descartarse.
4. Desplegar manualmente la versión nueva, manteniendo el bloqueo externo. Su arranque aplica el esquema completo antes de escuchar HTTP. Si falla, conservar el mantenimiento y revisar el error; no dejar servir una versión antigua como alternativa.
5. Comprobar que solo quedan instancias nuevas y que `scores_jti_unique` es único y válido en `pg_index`. En el entorno de verificación, comprobar un guardado, el rechazo de su reenvío sin alterar el nickname y el rechazo de un token firmado con el secreto anterior. Abrir el tráfico cuando esas condiciones se cumplan y restaurar el despliegue automático.

El índice se crea con `CREATE UNIQUE INDEX` normal durante ese corte, sin escritores activos. Su construcción puede bloquear escrituras; por eso el mantenimiento debe empezar antes de arrancar la nueva versión. `initPostgres` envía todo `schema.sql` con una sola llamada a `pool.query(schema)`: PostgreSQL ejecuta ese lote en una transacción implícita y [no permite `CREATE INDEX CONCURRENTLY` dentro de una transacción](https://www.postgresql.org/docs/17/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY). Cambiar solo esa sentencia rompería el arranque. Una migración sin corte necesitaría un migrador separado y un protocolo compatible entre versiones, fuera del alcance de este cambio.

Si la plataforma no permite garantizar el bloqueo y la retirada de todas las instancias antiguas, no desplegar esta migración hasta disponer de ese control. Un rollback tampoco debe reintroducir escritores sin jti con el tráfico abierto.
