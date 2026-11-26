import client from './client';
export const usersAPI = {
  list: () => client.get('/users').then(r => r.data),
  create: (data) => client.post('/users', data).then(r => r.data),
  update: (id, data) => client.put(`/users/${id}`, data).then(r => r.data),
  toggleStatus: (id) => client.patch(`/users/${id}/status`).then(r => r.data),
  resetPassword: (id, newPassword) => client.patch(`/users/${id}/reset-password`, { newPassword }).then(r => r.data),
};
