import { Router } from 'express';
import {
  createOrder, myOrders, getMyOrder, cancelMyOrder,
  listOrders, approveOrder, cancelOrder
} from './orders.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authenticateStudent } from '../../middleware/authenticateStudent.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();

// ── Rutas del estudiante ────────────────────────────────────────────
router.post('/', authenticateStudent, createOrder);
router.get('/my', authenticateStudent, myOrders);
router.get('/my/:id', authenticateStudent, getMyOrder);
router.post('/my/:id/cancel', authenticateStudent, cancelMyOrder);

// ── Rutas de admin / aux ────────────────────────────────────────────
router.get('/', authenticate, authorize('admin', 'aux'), listOrders);
router.post('/:id/approve', authenticate, authorize('admin', 'aux'), approveOrder);
router.post('/:id/cancel', authenticate, authorize('admin', 'aux'), cancelOrder);

export default router;
