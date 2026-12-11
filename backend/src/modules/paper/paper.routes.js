import { Router } from 'express';
import { listMaterials, saveMaterials, createFromPaper, attachImage, getImage, removeImage } from './paper.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';

// Solicitudes en papel (solo personal)
const router = Router();
router.use(authenticate, authorize('admin', 'aux'));

router.get('/materials', listMaterials);
router.put('/materials', authorize('admin'), saveMaterials);
router.post('/loans', createFromPaper);
router.get('/loans/:id/image', getImage);
router.post('/loans/:id/image', attachImage);
router.delete('/loans/:id/image', removeImage);

export default router;
