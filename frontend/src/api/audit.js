import client from './client';
export const auditAPI = {
  list: (params = {}) => client.get('/audit', { params }).then(r => r.data),
};
