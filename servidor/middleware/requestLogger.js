/**
 * Middleware de auditoría HTTP estructurada para la frontera `/api/*`.
 * Registra método, ruta, estado HTTP, latencia y usuario autenticado (sin secretos ni contraseñas).
 */
export function requestLogger(logger) {
  return (req, res, next) => {
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      const entry = {
        event: 'http.request',
        method: req.method,
        path: req.originalUrl?.split('?')[0] || req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100
      };
      if (req.session?.userId) entry.userId = req.session.userId;
      if (res.statusCode >= 500) logger.error(entry, 'Petición API con error de servidor');
      else if (res.statusCode >= 400) logger.warn(entry, 'Petición API rechazada');
      else logger.info(entry, 'Petición API completada');
    });
    next();
  };
}
