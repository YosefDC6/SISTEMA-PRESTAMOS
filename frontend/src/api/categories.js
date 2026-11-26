import client from './client';
export const categoriesAPI = {
  list: (all = false) => client.get(`/categories${all ? '?all=true' : ''}`).then(r => r.data),
  create: (data) => client.post('/categories', data).then(r => r.data),
  update: (id, data) => client.put(`/categories/${id}`, data).then(r => r.data),
  toggle: (id) => client.patch(`/categories/${id}/toggle`).then(r => r.data),
};
