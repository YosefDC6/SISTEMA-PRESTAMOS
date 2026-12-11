import { verifyEmail, resetWithToken, createStudentAccount, staffSendReset, staffTempPassword, studentMailLog } from './accounts.controller.js';
import { Router } from 'express';
import {
  register, loginStudent, getMe, changePassword, refreshStudent, myLoans,
  listStudents, getStudent, toggleStudentStatus,
  requestResetPassword, resetStudentPassword,
  mySessions, closeMySessions, logoutStudent, deleteStudent, myNotifications, readMyNotifications, updateMyEmail, lookupStudent, forgiveLate, findByName,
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
// Enlaces de los correos (activar cuenta, poner contraseña nueva)
router.post('/verify-email', verifyEmail);
router.post('/reset-with-token', resetWithToken);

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
router.get('/by-name', authenticate, authorize('admin', 'aux'), findByName);
router.post('/', authenticate, authorize('admin', 'aux'), createStudentAccount);
router.post('/:id/send-reset', authenticate, authorize('admin', 'aux'), staffSendReset);
router.post('/:id/temp-password', authenticate, authorize('admin'), requireConfirm, staffTempPassword);
router.get('/:id/mail-log', authenticate, authorize('admin', 'aux'), studentMailLog);
router.get('/:id', authenticate, authorize('admin', 'aux'), getStudent);
router.patch('/:id/forgive-late', authenticate, authorize('admin'), forgiveLate);
router.patch('/:id/status', authenticate, authorize('admin', 'aux'), toggleStudentStatus);
router.patch('/:id/reset-password', authenticate, authorize('admin'), requireConfirm, resetStudentPassword);
router.delete('/:id', authenticate, authorize('admin'), requireConfirm, deleteStudent);

export default router;
