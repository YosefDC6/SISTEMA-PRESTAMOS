import client from './client';

export const notificationsAPI = {
  list: (limit = 30) => client.get('/notifications', { params: { limit } }).then(r => r.data),
  badges: () => client.get('/notifications/badges').then(r => r.data),
  read: (ids) => client.post('/notifications/read', { ids }).then(r => r.data),
  readAll: () => client.post('/notifications/read', { all: true }).then(r => r.data),
};
