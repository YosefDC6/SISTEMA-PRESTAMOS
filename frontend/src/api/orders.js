import client from './client';
import axios from 'axios';

export const ordersAPI = {
  // Catálogo público (sin auth)
  getCatalog: (params = {}) => axios.get('/api/items/catalog', { params }).then(r => r.data),

  // Estudiante
  create: (data) => client.post('/orders', data).then(r => r.data),
  getMyOrders: () => client.get('/orders/my').then(r => r.data),
  getMyOrder: (id) => client.get(`/orders/my/${id}`).then(r => r.data),
  cancelMine: (id, reason) => client.post(`/orders/my/${id}/cancel`, { reason }).then(r => r.data),

  // Admin / Aux
  list: (params = {}) => client.get('/orders', { params }).then(r => r.data),
  approve: (id, data = {}) => client.post(`/orders/${id}/approve`, data).then(r => r.data),
  cancel: (id, reason) => client.post(`/orders/${id}/cancel`, { reason }).then(r => r.data),
};
