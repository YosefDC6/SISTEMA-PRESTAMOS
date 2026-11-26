import { Router } from 'express';
import { listCategories, createCategory, updateCategory, toggleCategory } from './categories.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.use(authenticate);
router.get('/', listCategories);
router.post('/', authorize('admin'), createCategory);
router.put('/:id', authorize('admin'), updateCategory);
router.patch('/:id/toggle', authorize('admin'), toggleCategory);
export default router;
