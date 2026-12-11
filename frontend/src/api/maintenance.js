import client from './client';

export const maintenanceAPI = {
  list: (status = 'open', item_id) => client.get('/maintenance', { params: { status, item_id } }).then(r => r.data),
  summary: () => client.get('/maintenance/summary').then(r => r.data),
  report: (data) => client.post('/maintenance', data).then(r => r.data),
  resolve: (id, action, resolution) => client.post(`/maintenance/${id}/resolve`, { action, resolution }).then(r => r.data),
  update: (id, problem) => client.patch(`/maintenance/${id}`, { problem }).then(r => r.data),
};
