---
type: Sprint
title: Sprint 1
description: Resumen de los hitos 1, 2 y 3 del Sprint 1 y base sobre la que evolucionó el proyecto.
timestamp: 2026-12-09
---

## Objetivo

Construir la base segura y por capas de **HELLFALL**: gestión de usuarios, autenticación con sesiones en servidor, control de acceso por roles (`user` / `admin`), persistencia en PostgreSQL, pruebas automatizadas, integración continua y despliegue público.

## Hitos alcanzados

1. **Hito 1 — Backend en memoria, reglas de usuarios y CI:**
   - Repositorios en memoria, `UserService` con validaciones de correo/contraseña y baja lógica (`status = 'deleted'`).
   - Rutas REST iniciales, pruebas unitarias/HTTP con Vitest y Supertest, y workflow de GitHub Actions.
2. **Hito 2 — Frontend web, sesiones, hash `bcryptjs` y CSRF:**
   - Interfaz web inicial con autenticación local, persistencia de sesión al recargar (`GET /api/auth/me`), cierre de sesión real (`POST /api/auth/logout`) y protección `X-CSRF-Token`.
   - Prototipo jugable del motor Canvas 2.5D conectado mediante `apiClient.js`.
3. **Hito 3 — Persistencia PostgreSQL, roles RBAC, variables de entorno y logs:**
   - Esquema SQL idempotente (`schema.sql`), repositorios PostgreSQL intercambiables (`*.pg.js`) y almacenamiento de sesiones en BD (`connect-pg-simple`).
   - Creación automática de cuenta administradora desde variables de entorno (`ADMIN_EMAIL` / `ADMIN_PASSWORD`), rutas protegidas de administración (`401`/`403`) y logs estructurados con Pino.

## Trazabilidad

El detalle completo de requisitos funcionales y no funcionales del Sprint 1 (`RF-01`..`RF-06`, `RNF-01`..`RNF-07`) está recogido en [REQUISITOS-SPRINTS.md](./REQUISITOS-SPRINTS.md) y [PBI-MAP.md](./PBI-MAP.md).
