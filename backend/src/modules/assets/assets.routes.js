import { Router } from 'express';
import {
  listAssets, assetsSummary, getAsset, getNextAssetCode, createAsset, updateAsset,
  deleteAsset, assetToLoan, exportAssets, importAssets,
} from './assets.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

// Inventario general: solo personal del laboratorio (los estudiantes no lo ven).
// Consultar: admin y auxiliares. Modificar: solo admin.
const router = Router();
router.use(authenticate, authorize('admin', 'aux'));
router.get('/', listAssets);
router.get('/summary', assetsSummary);
router.get('/next-code', getNextAssetCode);
router.get('/export.csv', exportAssets);
router.get('/:id', getAsset);
router.post('/', authorize('admin'), createAsset);
router.post('/import', authorize('admin'), importAssets);
router.put('/:id', authorize('admin'), updateAsset);
router.delete('/:id', authorize('admin'), deleteAsset);
router.post('/:id/to-loan', authorize('admin'), assetToLoan);
export default router;
