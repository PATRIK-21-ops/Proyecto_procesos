# HELLFALL · Registro de participación del Sprint 3

**6 de diciembre de 2026**

| Aportación | Evaluación y siguiente paso |
| --- | --- |
| [Instalaciones reproducibles, revisión del PR #23](https://github.com/PATRIK-21-ops/Proyecto_procesos/pull/23#pullrequestreview-6211842731) | La rama instala las versiones del lockfile en el CI y en producción. Con Node 24 pasaron las 99 pruebas y la instalación con `npm ci --omit=dev`. Queda pendiente comprobar la construcción de la imagen y la decisión de integración. |
| [Registro de puntuaciones, respuesta en la issue #22](https://github.com/PATRIK-21-ops/Proyecto_procesos/issues/22#issuecomment-7460858181) | El registro de partidas ya puntuadas reside en memoria. La propuesta es trasladar la comprobación a la base de datos con una restricción de unicidad y guardar el identificador de partida y la puntuación en la misma transacción. La corrección sigue pendiente. |
| [Multijugador, discusión #13](https://github.com/PATRIK-21-ops/Proyecto_procesos/discussions/13) | El sondeo periódico puede servir para el vestíbulo. Para los movimientos y disparos, valorar una prueba de sincronización en tiempo real antes de comprometer un modo cooperativo. |
