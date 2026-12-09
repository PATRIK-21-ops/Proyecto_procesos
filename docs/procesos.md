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

Las pruebas usan repositorios en memoria y adaptadores simulados (correo, OAuth y DOM mínimo), por lo que nunca dependen de servicios externos ni modifican la base de datos de producción.

## Despliegue continuo (CD)

- **Plataforma:** Render (<https://hellfall-game.onrender.com>) conectado a la rama `main`.
- **Contenedor local / Docker:** `docker compose up --build` levanta PostgreSQL 16 + contenedor Node.js 22 con `HEALTHCHECK` sobre `/api/health` y volumen persistente `hellfall_pg_data`.
- **Arranque resiliente:** [servidor/config/database.js](../servidor/config/database.js) aplica reintentos con espera incremental si PostgreSQL aún está arrancando, evitando caídas prematuras en despliegue.
