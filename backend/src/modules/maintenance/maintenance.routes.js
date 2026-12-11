import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { listTickets, summary, reportProblem, resolveTicket, updateTicket } from './maintenance.controller.js';

const router = Router();
router.use(authenticate, authorize('admin', 'aux'));
router.get('/', listTickets);
router.get('/summary', summary);
router.post('/', reportProblem);
router.post('/:id/resolve', resolveTicket);
router.patch('/:id', updateTicket);
export default router;
