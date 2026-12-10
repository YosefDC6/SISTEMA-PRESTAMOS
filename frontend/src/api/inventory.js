import client from './client';
export const inventoryAPI = {
  list: (params = {}) => client.get('/items', { params }).then(r => r.data),
  get: (id) => client.get(`/items/${id}`).then(r => r.data),
  create: (data) => client.post('/items', data).then(r => r.data),
  update: (id, data) => client.put(`/items/${id}`, data).then(r => r.data),
  changeStatus: (id, status) => client.patch(`/items/${id}/status`, { status }).then(r => r.data),
  // Mover unidades: { from: 'review'|'damaged', to: 'available'|'review'|'damaged'|'discard', quantity }
  moveUnits: (id, data) => client.patch(`/items/${id}/units`, data).then(r => r.data),
  setLendable: (id, lendable) => client.patch(`/items/${id}/lendable`, { lendable }).then(r => r.data),
  delete: (id) => client.delete(`/items/${id}`).then(r => r.data),
  history: (id) => client.get(`/items/${id}/history`).then(r => r.data),
  dashboard: () => client.get('/items/dashboard').then(r => r.data),
  nextCode: () => client.get('/items/next-code').then(r => r.data),
  checkCode: (code, excludeId = null) =>
    client.get('/items/check-code', { params: { code, ...(excludeId ? { excludeId } : {}) } }).then(r => r.data),
};

// Importación masiva desde CSV/Excel (el navegador lee el archivo y manda las filas)
inventoryAPI.importRows = (data) => client.post('/items/import', data, { timeout: 120000 }).then(r => r.data);
