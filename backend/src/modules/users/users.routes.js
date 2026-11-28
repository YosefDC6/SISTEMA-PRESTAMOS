import { Router } from 'express';
import { listUsers, createUser, updateUser, toggleStatus, resetPassword, deleteUser } from './users.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { requireConfirm } from '../../middleware/requireConfirm.js';

const router = Router();
router.use(authenticate);
router.get('/', authorize('admin'), listUsers);
router.post('/', authorize('admin'), requireConfirm, createUser);
router.put('/:id', authorize('admin'), requireConfirm, updateUser);
router.patch('/:id/status', authorize('admin'), requireConfirm, toggleStatus);
router.patch('/:id/reset-password', authorize('admin'), requireConfirm, resetPassword);
router.delete('/:id', authorize('admin'), requireConfirm, deleteUser);
export default router;
