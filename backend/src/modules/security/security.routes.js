import { Router } from 'express';
import { listEvents, summary } from './security.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/events', listEvents);
router.get('/summary', summary);
export default router;
