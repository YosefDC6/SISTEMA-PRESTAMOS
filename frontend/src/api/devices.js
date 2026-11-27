import client from './client';

export const devicesAPI = {
  list: () => client.get('/devices').then(r => r.data),
  approve: (id) => client.post(`/devices/${id}/approve`).then(r => r.data),
  revoke: (id) => client.post(`/devices/${id}/revoke`).then(r => r.data),
  rename: (id, name) => client.put(`/devices/${id}`, { name }).then(r => r.data),
  remove: (id) => client.delete(`/devices/${id}`).then(r => r.data),
  addresses: () => client.get('/server/addresses').then(r => r.data),
};
