import { Router } from 'express';
import {
  register, loginStudent, getMe, changePassword, refreshStudent, myLoans,
  listStudents, getStudent, toggleStudentStatus,
  requestResetPassword, resetStudentPassword,
  mySessions, closeMySessions, logoutStudent, deleteStudent, myNotifications, readMyNotifications, updateMyEmail, lookupStudent, forgiveLate,
} from './students.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authenticateStudent } from '../../middleware/authenticateStudent.js';
import { authorize } from '../../middleware/authorize.js';
import { requireConfirm } from '../../middleware/requireConfirm.js';

const router = Router();

// ── Rutas públicas ──────────────────────────────────────────────────
router.post('/register', register);
router.post('/login', loginStudent);
router.post('/request-reset', requestResetPassword);

// ── Rutas del estudiante autenticado ────────────────────────────────
router.get('/me', authenticateStudent, getMe);
router.get('/me/loans', authenticateStudent, myLoans);
router.post('/change-password', authenticateStudent, changePassword);
router.patch('/me/email', authenticateStudent, updateMyEmail);
router.post('/refresh', authenticateStudent, refreshStudent);
router.post('/logout', authenticateStudent, logoutStudent);
router.get('/me/sessions', authenticateStudent, mySessions);
router.delete('/me/sessions', authenticateStudent, closeMySessions);
router.delete('/me/sessions/:id', authenticateStudent, closeMySessions);
router.get('/me/notifications', authenticateStudent, myNotifications);
router.post('/me/notifications/read', authenticateStudent, readMyNotifications);

// ── Rutas de administración (admin / aux) ───────────────────────────
router.get('/', authenticate, authorize('admin', 'aux'), listStudents);
router.get('/lookup', authenticate, authorize('admin', 'aux'), lookupStudent);
router.get('/:id', authenticate, authorize('admin', 'aux'), getStudent);
router.patch('/:id/forgive-late', authenticate, authorize('admin'), forgiveLate);
router.patch('/:id/status', authenticate, authorize('admin', 'aux'), toggleStudentStatus);
router.patch('/:id/reset-password', authenticate, authorize('admin'), requireConfirm, resetStudentPassword);
router.delete('/:id', authenticate, authorize('admin'), requireConfirm, deleteStudent);

export default router;
