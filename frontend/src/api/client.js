import axios from 'axios';
import { areaFromPath, getToken, clearToken } from '../utils/session';

const client = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  // Cada área (personal / estudiantes) usa su propia sesión
  const token = getToken(areaFromPath());
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 401) {
      // Sesión vencida o cerrada: se borra solo la de esta área y la app manda
      // al login correspondiente, que regresa a esta misma página al entrar.
      const area = areaFromPath();
      clearToken(area);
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
    return Promise.reject(data || { error: 'Error de conexión.' });
  }
);

export default client;
