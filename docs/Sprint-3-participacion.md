# HELLFALL · Registro de participación del Sprint 3

**Patrik Lopes Bulhoes de Oliveira** ([PATRIK-21-ops](https://github.com/PATRIK-21-ops))  
Actualizado el 9 de diciembre de 2026.

## Tres aportaciones clave a otros proyectos

### 1. Tablero · Envío de monedas

[Issue #53](https://github.com/Luis-Lorenzo/Tablero/issues/53) · [PR #54](https://github.com/Luis-Lorenzo/Tablero/pull/54) · Abierta

Al intentar enviar 5 monedas a otro jugador, borraba el `1` inicial y el formulario volvía a ponerlo. Cambié el campo para que pueda quedarse vacío mientras se escribe. Añadí pruebas de transferencias de 5 y 25 monedas y comprobaciones para impedir el envío de cantidades vacías o iguales a cero.

En la [revisión de la PR](https://github.com/Luis-Lorenzo/Tablero/pull/54#discussion_r4755650632) salió otro caso. Si escribías 80 y solo tenías 50, se enviaban 50 sin avisar. En el [segundo commit](https://github.com/Luis-Lorenzo/Tablero/commit/e131357b3e8c218c8956836402c281f720926b11) mantuve visible la cantidad escrita, añadí el aviso de fondos insuficientes y desactivé **Enviar** hasta que el jugador corrija el importe.

### 2. La Grada Colchonera · Selección Brasileña

[PR #79 con capturas de Mods, Vestuario y Contratar](https://github.com/VelaElDios/la-grada-colchonera-saas/pull/79) · Abierta

Añadí la Selección Brasileña como opción en **Ajustes → Mods**. Al activarla por primera vez, el jugador recibe a Marcos, Marquinhos, Lucas Paquetá y Raphinha. En **Vestuario** se ven los 18 jugadores y en **Contratar** se pueden conseguir los 14 restantes. El mod también incluye dos seleccionadores, cuatro equipaciones, cuatro logros y un tema en verde, amarillo y azul.

Con una cuenta nueva comprobé que el vestuario empezaba con 4 de 18 jugadores, que Brasil seguía activo al recargar y que al desactivarlo volvía el Atlético de Madrid. Las 407 pruebas del proyecto pasaron en local.

### 3. Procesos2627 de Alexuss28 · Turnos entre dos semanas

[Issue #13](https://github.com/Alexuss28/Procesos2627/issues/13) · Cerrada tras integrarse la [PR #20 de Alexuss28](https://github.com/Alexuss28/Procesos2627/pull/20) el 7 de diciembre

Detecté que un turno del domingo a las 22:00 al lunes a las 06:00 sumaba las ocho horas al domingo. Al consultar la semana siguiente, el empleado aparecía libre el lunes por la madrugada.

Documenté cómo reproducirlo y propuse contar solo las horas que caen dentro de cada día. Alexuss28 aplicó la corrección. Ahora se contabilizan dos horas el domingo y seis el lunes, y ambos tramos siguen vinculados al mismo turno.

## Seguimiento de las aportaciones recibidas en HELLFALL

- **Instalación de dependencias.** En la [revisión de la PR #23 de Rizzzoos](https://github.com/PATRIK-21-ops/Proyecto_procesos/pull/23#pullrequestreview-6211842731) comprobé con Node 24 que pasaban las 99 pruebas y que `npm ci --omit=dev` instalaba las dependencias de producción. No probé la construcción de la imagen de Docker en local. La PR se integró el 9 de diciembre.
- **Puntuaciones duplicadas.** En mi [respuesta a la issue #22 de laura080504](https://github.com/PATRIK-21-ops/Proyecto_procesos/issues/22#issuecomment-7460858181) propuse guardar un identificador único junto con la puntuación para que un reinicio no permitiera volver a registrar la misma partida. AdrianMompo ha presentado la [PR #29](https://github.com/PATRIK-21-ops/Proyecto_procesos/pull/29) con esa corrección y pruebas de persistencia. Sigue abierta.
- **Multijugador.** JoseManuelR2 propuso consultar el estado de la sala cada uno o dos segundos. En la [discusión #13](https://github.com/PATRIK-21-ops/Proyecto_procesos/discussions/13#discussioncomment-20247356) expliqué que empezaría así para saber cuándo están listos los dos jugadores y que usaría WebSockets para sincronizar la partida en tiempo real. Sigue siendo una propuesta.
