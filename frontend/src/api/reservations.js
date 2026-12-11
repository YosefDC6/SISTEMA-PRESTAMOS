import client from './client';

export const reservationsAPI = {
  // Personal
  list: (status = 'upcoming') => client.get('/reservations', { params: { status } }).then(r => r.data),
  check: (data) => client.post('/reservations/check', data).then(r => r.data),
  create: (data) => client.post('/reservations', data).then(r => r.data),
  decide: (id, action, reason) => client.patch(`/reservations/${id}`, { action, reason }).then(r => r.data),
  deliver: (id) => client.post(`/reservations/${id}/deliver`).then(r => r.data),
  // Alumno
  mine: () => client.get('/reservations/mine').then(r => r.data),
  request: (data) => client.post('/reservations/mine', data).then(r => r.data),
  checkMine: (data) => client.post('/reservations/mine/check', data).then(r => r.data),
  cancelMine: (id) => client.delete(`/reservations/mine/${id}`).then(r => r.data),
};
