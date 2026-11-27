import { Router } from 'express';
import { listUsers, createUser, updateUser, toggleStatus, resetPassword, deleteUser } from './users.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.use(authenticate);
router.get('/', authorize('admin'), listUsers);
router.post('/', authorize('admin'), createUser);
router.put('/:id', authorize('admin'), updateUser);
router.patch('/:id/status', authorize('admin'), toggleStatus);
router.patch('/:id/reset-password', authorize('admin'), resetPassword);
router.delete('/:id', authorize('admin'), deleteUser);
export default router;
