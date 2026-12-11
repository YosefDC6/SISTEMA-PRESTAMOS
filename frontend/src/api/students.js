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
  logout: (token) =>
    unwrap(axios.post('/api/students/logout', null, { headers: { Authorization: `Bearer ${token}` } })),
  // Enlaces de los correos
  verifyEmail: (token) => client.post('/students/verify-email', { token }).then(r => r.data),
  resetWithToken: (token, password) => client.post('/students/reset-with-token', { token, password }).then(r => r.data),
  // Personal: cuentas y correos
  createAccount: (data) => client.post('/students', data).then(r => r.data),
  sendReset: (id) => client.post(`/students/${id}/send-reset`).then(r => r.data),
  tempPassword: (id) => client.post(`/students/${id}/temp-password`).then(r => r.data),
  mailLog: (id) => client.get(`/students/${id}/mail-log`).then(r => r.data),
  requestReset: (control_number) =>
    unwrap(axios.post('/api/students/request-reset', { control_number })),

  // Estudiante autenticado
  getMe: (token) =>
    unwrap(axios.get('/api/students/me', { headers: { Authorization: `Bearer ${token}` } })),
  // Material sin devolver (con fecha límite)
  myLoans: () => client.get('/students/me/loans').then(r => r.data),
  // Correo para avisos de devolución
  updateEmail: (email, email_notices) => client.patch('/students/me/email', { email, email_notices }).then(r => r.data),
  changePassword: (currentPassword, newPassword) =>
    client.post('/students/change-password', { currentPassword, newPassword }).then(r => r.data),
  // "Mantener la sesión iniciada" desde el perfil → { token, remember }
  setRemember: (remember) => client.post('/students/refresh', { remember }).then(r => r.data),
  // Dispositivos donde tiene la sesión abierta
  sessions: () => client.get('/students/me/sessions').then(r => r.data),
  closeSession: (id) => client.delete(`/students/me/sessions/${id}`).then(r => r.data),
  closeOtherSessions: () => client.delete('/students/me/sessions').then(r => r.data),

  // Administración (admin/aux)
  list: (params = {}) => client.get('/students', { params }).then(r => r.data),
  getStudent: (id) => client.get(`/students/${id}`).then(r => r.data),
  // Escribir o escanear la credencial al prestar
  lookup: (q) => client.get('/students/lookup', { params: { q } }).then(r => r.data),
  forgiveLate: (id) => client.patch(`/students/${id}/forgive-late`).then(r => r.data),
  toggleStatus: (id) => client.patch(`/students/${id}/status`).then(r => r.data),
  // Borrar por completo (desactivadas o pendientes); confirm = número de control
  remove: (id, confirm) => client.delete(`/students/${id}`, { data: { confirm } }).then(r => r.data),
  resetPassword: (id, password) =>
    client.patch(`/students/${id}/reset-password`, { password }).then(r => r.data),
};

// Avisos del alumno (pedido aprobado / rechazado). Misma forma que la API de
// notificaciones del personal, para usar la misma campana.
export const studentNotificationsAPI = {
  list: () => client.get('/students/me/notifications').then(r => r.data),
  read: (ids) => client.post('/students/me/notifications/read', { ids }).then(r => r.data),
  readAll: () => client.post('/students/me/notifications/read', { all: true }).then(r => r.data),
};
