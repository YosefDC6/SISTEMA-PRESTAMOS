import { Router } from 'express';
import { listCounts, getCount, startCount, scan, setLine, closeCount, applyCount, deleteCount } from './counts.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

// Personal (admin y auxiliar) cuenta; solo un administrador ajusta el inventario.
const router = Router();
router.use(authenticate);
router.get('/', listCounts);
router.post('/', startCount);
router.get('/:id', getCount);
router.post('/:id/scan', scan);
router.put('/:id/items/:itemId', setLine);
router.post('/:id/close', closeCount);
router.post('/:id/apply', authorize('admin'), applyCount);
router.delete('/:id', deleteCount);
export default router;
