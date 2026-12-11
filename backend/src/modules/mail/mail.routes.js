import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { badRequest } from '../../utils/http.js';
import { logAudit } from '../../utils/auditHelper.js';
import { mailStatus, sendMail, sendPendingNotices, EMAIL_RE } from './mail.service.js';

const router = Router();
router.use(authenticate, authorize('admin'));

router.get('/status', async (req, res, next) => {
  try { res.json(await mailStatus()); } catch (err) { next(err); }
});

// Correo de prueba para revisar que la configuración SMTP funciona
router.post('/test', async (req, res, next) => {
  try {
    const to = String(req.body?.to || '').trim();
    if (!EMAIL_RE.test(to)) throw badRequest('Escribe un correo válido.');
    try {
      await sendMail({
        to,
        subject: 'Prueba de avisos del laboratorio',
        text: 'Si te llegó este correo, los avisos de devolución están bien configurados.',
        html: '<p>Si te llegó este correo, los avisos de devolución están bien configurados.</p>',
      });
    } catch (err) {
      throw badRequest(`No se pudo enviar: ${err.message}`);
    }
    await logAudit(req.user.id, 'mail_test', 'mail', null, { to });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Revisa y manda ahora los avisos pendientes (sin esperar la hora)
router.post('/run', async (req, res, next) => {
  try { res.json(await sendPendingNotices({ force: true })); } catch (err) { next(err); }
});

export default router;
