import client from './client';

export const backupAPI = {
  // La copia sale cifrada con la clave que escribe el admin (POST: la clave no va en la dirección)
  getBackup: (password, passwordConfirm) => client.post('/backup', { password, password_confirm: passwordConfirm },
    { responseType: 'blob', timeout: 180000 }).then(r => r.data),
  // Hace la copia automática ahora (se guarda en la carpeta del servidor)
  runAuto: () => client.post('/backup/auto', {}, { timeout: 180000 }).then(r => r.data),
  getDbInfo: () => client.get('/backup/info').then(r => r.data),
};
