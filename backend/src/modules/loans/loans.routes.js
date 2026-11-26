import { Router } from 'express';
import { listLoans, getLoan, createLoan, updateLoan } from './loans.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
// Solo personal del laboratorio (los tokens de estudiante ya no pasan authenticate)
router.use(authenticate, authorize('admin', 'aux'));
router.get('/', listLoans);
router.get('/:id', getLoan);
router.post('/', createLoan);
router.put('/:id', updateLoan);
export default router;
