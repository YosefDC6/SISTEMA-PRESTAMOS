import client from './client';

export const backupAPI = {
  getBackup: () => client.get('/backup', { responseType: 'blob' }).then(r => r.data),
  getDbInfo: () => client.get('/backup/info').then(r => r.data),
};
