import { Router } from 'express';
import { login, changePassword, getMe, updateProfile, adminResetOwnPassword } from './auth.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.post('/login', login);
router.post('/change-password', authenticate, changePassword);
router.put('/profile', authenticate, updateProfile);
router.post('/admin-reset-password', authenticate, authorize('admin'), adminResetOwnPassword);
router.get('/me', authenticate, getMe);
export default router;

