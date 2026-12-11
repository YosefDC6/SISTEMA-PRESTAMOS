import client from './client';

// Avisos de devolución por correo (solo admin)
export const mailAPI = {
  status: () => client.get('/mail/status').then(r => r.data),
  test: (to) => client.post('/mail/test', { to }, { timeout: 45000 }).then(r => r.data),
  run: () => client.post('/mail/run', {}, { timeout: 120000 }).then(r => r.data),
};
