import { Router } from 'express';
import { generateBackup, getBackupInfo, runAutoBackupNow } from './backup.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { requireConfirm } from '../../middleware/requireConfirm.js';

const router = Router();

// Todas las rutas de backup requieren autenticación y nivel de acceso de administrador
router.use(authenticate);
router.use(authorize('admin'));

// La copia se pide con POST (la clave va en el cuerpo, no en la dirección)
router.post('/', requireConfirm, generateBackup);
router.get('/info', getBackupInfo);
router.post('/auto', runAutoBackupNow);

export default router;
