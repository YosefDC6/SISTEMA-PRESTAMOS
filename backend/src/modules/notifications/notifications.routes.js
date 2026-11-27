import { Router } from 'express';
import { listNotifications, markRead, getBadges } from './notifications.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.use(authenticate, authorize('admin', 'aux'));
router.get('/', listNotifications);
router.get('/badges', getBadges);
router.post('/read', markRead);
export default router;
