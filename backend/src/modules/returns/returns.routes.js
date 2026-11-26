import { Router } from 'express';
import { registerReturn } from './returns.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.use(authenticate, authorize('admin', 'aux'));
router.post('/', registerReturn);
export default router;
