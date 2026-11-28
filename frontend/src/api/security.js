import client from './client';

export const securityAPI = {
  events: (params) => client.get('/security/events', { params }).then((r) => ({ rows: r.data, total: Number(r.headers['x-total-count'] || r.data.length) })),
  summary: () => client.get('/security/summary').then((r) => r.data),
};
