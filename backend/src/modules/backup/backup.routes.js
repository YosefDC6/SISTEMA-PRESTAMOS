import { Router } from 'express';
import { generateBackup, getBackupInfo } from './backup.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();

// Todas las rutas de backup requieren autenticación y nivel de acceso de administrador
router.use(authenticate);
router.use(authorize('admin'));

router.get('/', generateBackup);
router.get('/info', getBackupInfo);

export default router;
