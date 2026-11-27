import client from './client';

// Inventario general del laboratorio (no visible para estudiantes)
export const assetsAPI = {
  list: (params = {}) => client.get('/assets', { params }).then(r => r.data),
  summary: () => client.get('/assets/summary').then(r => r.data),
  get: (id) => client.get(`/assets/${id}`).then(r => r.data),
  nextCode: () => client.get('/assets/next-code').then(r => r.data),
  create: (data) => client.post('/assets', data).then(r => r.data),
  update: (id, data) => client.put(`/assets/${id}`, data).then(r => r.data),
  delete: (id) => client.delete(`/assets/${id}`).then(r => r.data),
  // Habilitar unidades para préstamo: { quantity, visible_to_students }
  toLoan: (id, data) => client.post(`/assets/${id}/to-loan`, data).then(r => r.data),
  importRows: (data) => client.post('/assets/import', data, { timeout: 120000 }).then(r => r.data),
  exportCsv: async (params = {}) => {
    const res = await client.get('/assets/export.csv', { params, responseType: 'blob', timeout: 60000 });
    const cd = res.headers['content-disposition'] || '';
    const name = (cd.match(/filename="([^"]+)"/) || [])[1] || 'inventario_general.csv';
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
