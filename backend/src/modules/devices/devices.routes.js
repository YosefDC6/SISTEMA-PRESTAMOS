import { Router } from 'express';
import { listDevices, approveDevice, revokeDevice, renameDevice, deleteDevice } from './devices.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { requireConfirm } from '../../middleware/requireConfirm.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listDevices);
router.post('/:id/approve', requireConfirm, approveDevice);
router.post('/:id/revoke', revokeDevice);
router.put('/:id', renameDevice);
router.delete('/:id', requireConfirm, deleteDevice);
export default router;
