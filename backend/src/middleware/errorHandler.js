import { HttpError } from '../utils/http.js';

export const errorHandler = (err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
  }
  // JSON mal formado en el cuerpo de la petición
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'La petición es demasiado grande.' });
  }
  // Errores de cliente generados por Express (p. ej. archivo estático inexistente)
  const status = err.status || err.statusCode;
  if (status && status >= 400 && status < 500) {
    return res.status(status).json({ error: status === 404 ? 'No encontrado.' : 'Petición inválida.' });
  }

  console.error('Error:', err.message);
  if (err.code === '23505') {
    return res.status(400).json({ error: 'Ya existe un registro con ese valor único.' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Referencia inválida. El recurso relacionado no existe.' });
  }
  if (err.code === '23514') {
    return res.status(400).json({ error: 'Los datos no cumplen las reglas del sistema (cantidades o estados inválidos).' });
  }
  if (err.code === '22P02') {
    return res.status(400).json({ error: 'Formato de dato inválido.' });
  }
  res.status(500).json({ error: 'Error interno del servidor.' });
};
