import client from './client';

export const countsAPI = {
  list: () => client.get('/counts').then(r => r.data),
  get: (id) => client.get(`/counts/${id}`).then(r => r.data),
  start: (data = {}) => client.post('/counts', data).then(r => r.data),
  scan: (id, code, add = 1) => client.post(`/counts/${id}/scan`, { code, add }).then(r => r.data),
  setLine: (id, itemId, counted_qty) => client.put(`/counts/${id}/items/${itemId}`, { counted_qty }).then(r => r.data),
  close: (id) => client.post(`/counts/${id}/close`).then(r => r.data),
  apply: (id) => client.post(`/counts/${id}/apply`).then(r => r.data),
  discard: (id) => client.delete(`/counts/${id}`).then(r => r.data),
};
