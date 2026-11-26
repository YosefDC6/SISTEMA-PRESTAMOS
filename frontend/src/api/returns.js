import client from './client';
export const returnsAPI = {
  register: (data) => client.post('/returns', data).then(r => r.data),
};
