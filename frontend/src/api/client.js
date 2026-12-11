import axios from 'axios';
import { areaFromPath, clearSessionMark } from '../utils/session';
import { isBackgroundNow } from '../utils/activity';
import { confirmToken, clearConfirmToken, requestConfirm } from '../utils/confirm';

const client = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  // La sesión va sola en su cookie (personal y estudiantes tienen cada uno la suya).
  // Si la persona lleva rato sin tocar nada, la petición es automática: no cuenta como uso.
  if (isBackgroundNow()) config.headers['X-Lab-Fondo'] = '1';
  // Permiso de "contraseña confirmada" vigente (acciones delicadas)
  const ct = areaFromPath() === 'staff' ? confirmToken() : null;
  if (ct) config.headers['X-Confirm-Token'] = ct;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 401) {
      // Sesión vencida o cerrada: se borra solo la de esta área y la app manda
      // al login correspondiente, que regresa a esta misma página al entrar.
      const area = areaFromPath();
      clearSessionMark(area);
      window.dispatchEvent(new CustomEvent('lab:session-ended', {
        detail: { area, reason: err.response?.data?.error || 'Tu sesión terminó. Vuelve a iniciar sesión.' },
      }));
    }
    // En descargas (responseType: 'blob') el error también llega como Blob
    let data = err.response?.data;
    if (data instanceof Blob) {
      try { data = JSON.parse(await data.text()); } catch { data = null; }
    }
    if (!err.response) return Promise.reject({ error: 'No hay conexión con el servidor.' });
    // Acción delicada: se pide la contraseña y se repite la petición una vez
    if (err.response.status === 403 && data?.code === 'CONFIRM_REQUIRED' && !err.config?._confirmed) {
      clearConfirmToken();
      try {
        await requestConfirm();
      } catch {
        return Promise.reject({ error: 'Se canceló: no se confirmó la contraseña.', cancelled: true });
      }
      return client({ ...err.config, _confirmed: true });
    }
    if (err.response.status === 403 && data?.code === 'HTTPS_REQUIRED') {
      window.dispatchEvent(new CustomEvent('lab:https-required', { detail: data }));
    }
    return Promise.reject(data || { error: 'Error de conexión.' });
  }
);

export default client;
