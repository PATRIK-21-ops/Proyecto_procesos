import { Router } from 'express';

/**
 * Adaptador HTTP ligero para validar dominios permitidos sin incrustar rutas sueltas en `app.js`.
 */
export function probeRoutes({ userService }) {
  const router = Router();
  router.post('/dominio', (req, res) => {
    try {
      const { email } = req.body || {};
      return res.status(200).json(userService.verificarDominioEmail(email));
    } catch (error) {
      return res.status(400).json({ error: error.message || 'Petición inválida' });
    }
  });
  return router;
}
