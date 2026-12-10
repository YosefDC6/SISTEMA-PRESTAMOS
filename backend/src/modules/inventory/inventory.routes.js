import { Router } from 'express';
import {
  listItems, getItem, getItemHistory, createItem, updateItem, changeItemStatus, moveUnits, deleteItem,
  getDashboardStats, getNextCode, checkCode, getCatalog, importItems, setLendable,
} from './inventory.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { authenticateStudent } from '../../middleware/authenticateStudent.js';

const router = Router();

// Catálogo para estudiantes: solo con su sesión (el QR de los salones es público)
router.get('/catalog', authenticateStudent, getCatalog);

router.use(authenticate, authorize('admin', 'aux'));
router.get('/dashboard', getDashboardStats);
router.get('/', listItems);
router.get('/next-code', getNextCode);
router.get('/check-code', checkCode);
router.get('/:id/history', getItemHistory);
router.get('/:id', getItem);
router.post('/', authorize('admin'), createItem);
router.post('/import', authorize('admin'), importItems);
router.put('/:id', authorize('admin'), updateItem);
router.patch('/:id/status', authorize('admin'), changeItemStatus);
router.patch('/:id/units', authorize('admin'), moveUnits);
router.patch('/:id/lendable', authorize('admin'), setLendable);
router.delete('/:id', authorize('admin'), deleteItem);
export default router;
