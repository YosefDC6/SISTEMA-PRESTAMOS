import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { authenticateStudent } from '../../middleware/authenticateStudent.js';
import {
  listReservations, checkAvailability, createReservation, decideReservation, deliverReservation,
  myReservations, requestReservation, cancelMyReservation,
} from './reservations.controller.js';

const router = Router();

// Portal del alumno
router.get('/mine', authenticateStudent, myReservations);
router.post('/mine', authenticateStudent, requestReservation);
router.post('/mine/check', authenticateStudent, checkAvailability);
router.delete('/mine/:id', authenticateStudent, cancelMyReservation);

// Personal
router.use(authenticate, authorize('admin', 'aux'));
router.get('/', listReservations);
router.post('/check', checkAvailability);
router.post('/', createReservation);
router.patch('/:id', decideReservation);
router.post('/:id/deliver', deliverReservation);
export default router;
