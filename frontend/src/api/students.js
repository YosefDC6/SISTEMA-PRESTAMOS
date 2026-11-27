import axios from 'axios';
import client from './client';

// Las rutas públicas usan axios directo (sin token); aquí se normaliza el error
// para que las pantallas reciban { error: '...' } igual que con `client`.
const unwrap = (p) => p
  .then(r => r.data)
  .catch(e => Promise.reject(e?.response?.data || { error: 'No hay conexión con el servidor.' }));

export const studentsAPI = {
  // Públicas
  register: (data) => unwrap(axios.post('/api/students/register', data)),
  login: (control_number, password, remember = false) =>
    unwrap(axios.post('/api/students/login', { control_number, password, remember })),
  refresh: (token) =>
    unwrap(axios.post('/api/students/refresh', null, { headers: { Authorization: `Bearer ${token}` } })),
  requestReset: (control_number) =>
    unwrap(axios.post('/api/students/request-reset', { control_number })),

  // Estudiante autenticado
  getMe: (token) =>
    unwrap(axios.get('/api/students/me', { headers: { Authorization: `Bearer ${token}` } })),
  // Material sin devolver (con fecha límite)
  myLoans: () => client.get('/students/me/loans').then(r => r.data),
  changePassword: (currentPassword, newPassword) =>
    client.post('/students/change-password', { currentPassword, newPassword }).then(r => r.data),

  // Administración (admin/aux)
  list: (params = {}) => client.get('/students', { params }).then(r => r.data),
  getStudent: (id) => client.get(`/students/${id}`).then(r => r.data),
  toggleStatus: (id) => client.patch(`/students/${id}/status`).then(r => r.data),
  resetPassword: (id, password) =>
    client.patch(`/students/${id}/reset-password`, { password }).then(r => r.data),
};
