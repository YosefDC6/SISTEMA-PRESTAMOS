import client from './client';
import axios from 'axios';

// Normaliza errores de axios directo a { error: '...' } (igual que `client`),
// para que la pantalla de login muestre el mensaje real del servidor.
const unwrap = (p) => p
  .then(r => r.data)
  .catch(e => Promise.reject(e?.response?.data || { error: 'No hay conexión con el servidor.' }));

export const authAPI = {
  // Confirmar la contraseña antes de una acción delicada (permiso de 5 min)
  confirm: (password) => client.post('/auth/confirm', { password }).then((r) => r.data),
  login: (username, password, remember = false) => unwrap(axios.post('/api/auth/login', { username, password, remember })),
  refresh: (token) => unwrap(axios.post('/api/auth/refresh', null, { headers: { Authorization: `Bearer ${token}` } })),
  getMe: (token) => unwrap(axios.get('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })),
  changePassword: async (currentPassword, newPassword) => {
    const res = await client.post('/auth/change-password', { currentPassword, newPassword });
    return res.data;
  },
  updateProfile: async (data) => {
    const res = await client.put('/auth/profile', data);
    return res.data;
  },
  adminResetOwnPassword: async (newPassword, confirmPassword) => {
    const res = await client.post('/auth/admin-reset-password', { newPassword, confirmPassword });
    return res.data;
  },
};
