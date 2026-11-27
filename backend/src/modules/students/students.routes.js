import { Router } from 'express';
import {
  register, loginStudent, getMe, changePassword, refreshStudent, myLoans,
  listStudents, getStudent, toggleStudentStatus,
  requestResetPassword, resetStudentPassword
} from './students.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authenticateStudent } from '../../middleware/authenticateStudent.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();

// ── Rutas públicas ──────────────────────────────────────────────────
router.post('/register', register);
router.post('/login', loginStudent);
router.post('/request-reset', requestResetPassword);

// ── Rutas del estudiante autenticado ────────────────────────────────
router.get('/me', authenticateStudent, getMe);
router.get('/me/loans', authenticateStudent, myLoans);
router.post('/change-password', authenticateStudent, changePassword);
router.post('/refresh', authenticateStudent, refreshStudent);

// ── Rutas de administración (admin / aux) ───────────────────────────
router.get('/', authenticate, authorize('admin', 'aux'), listStudents);
router.get('/:id', authenticate, authorize('admin', 'aux'), getStudent);
router.patch('/:id/status', authenticate, authorize('admin', 'aux'), toggleStudentStatus);
router.patch('/:id/reset-password', authenticate, authorize('admin'), resetStudentPassword);

export default router;
