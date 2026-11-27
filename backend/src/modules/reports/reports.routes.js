import { Router } from 'express';
import { loansReport, itemUsageReport, damagesReport, overdueReport, summary, periodSummary } from './reports.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router = Router();
router.use(authenticate, authorize('admin', 'aux'));
router.get('/summary', summary);
router.get('/period', periodSummary);
router.get('/loans.csv', loansReport);
router.get('/items.csv', itemUsageReport);
router.get('/damages.csv', damagesReport);
router.get('/overdue.csv', overdueReport);
export default router;
