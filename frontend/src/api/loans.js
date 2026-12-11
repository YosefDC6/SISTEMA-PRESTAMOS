import client from './client';
export const loansAPI = {
  list: (params = {}) => client.get('/loans', { params }).then(r => r.data),
  // Por páginas: { rows, total }
  page: (params = {}) => client.get('/loans', { params }).then(r => ({ rows: r.data, total: Number(r.headers['x-total-count']) || r.data.length })),
  get: (id) => client.get(`/loans/${id}`).then(r => r.data),
  create: (data) => client.post('/loans', data).then(r => r.data),
  update: (id, data) => client.put(`/loans/${id}`, data).then(r => r.data),
};
