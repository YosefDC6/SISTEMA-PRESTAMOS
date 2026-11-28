import axios from 'axios';

// Datos públicos del servidor (no requieren sesión)
export const serverAPI = {
  /** { active, required, secure, local, port, url, fingerprint, idle_minutes } */
  secure: () => axios.get('/api/server/secure', { timeout: 8000 }).then((r) => r.data),
};
