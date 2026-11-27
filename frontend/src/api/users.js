import client from './client';
export const usersAPI = {
  list: () => client.get('/users').then(r => r.data),
  create: (data) => client.post('/users', data).then(r => r.data),
  update: (id, data) => client.put(`/users/${id}`, data).then(r => r.data),
  toggleStatus: (id) => client.patch(`/users/${id}/status`).then(r => r.data),
  // Borrar por completo (solo cuentas desactivadas); confirm = nombre de usuario
  remove: (id, confirm) => client.delete(`/users/${id}`, { data: { confirm } }).then(r => r.data),
  resetPassword: (id, newPassword) => client.patch(`/users/${id}/reset-password`, { newPassword }).then(r => r.data),
};
