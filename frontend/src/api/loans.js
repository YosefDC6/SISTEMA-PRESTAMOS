import client from './client';
export const loansAPI = {
  list: (params = {}) => client.get('/loans', { params }).then(r => r.data),
  get: (id) => client.get(`/loans/${id}`).then(r => r.data),
  create: (data) => client.post('/loans', data).then(r => r.data),
  update: (id, data) => client.put(`/loans/${id}`, data).then(r => r.data),
};
