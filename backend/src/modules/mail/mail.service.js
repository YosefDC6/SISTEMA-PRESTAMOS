// Avisos de devolución por correo (opcional).
//
// Solo funciona si en el .env hay SMTP_HOST (y normalmente SMTP_USER/SMTP_PASS).
// Cada préstamo de un alumno recibe como máximo dos correos:
//   - due_today: la mañana del día en que vence (a partir de MAIL_NOTICE_HOUR)
//   - overdue:   cuando ya venció y sigue sin devolverse
// El correo sale al que el alumno puso en su perfil o, si no puso ninguno, al que
// resulta de STUDENT_EMAIL_PATTERN (ej. L{control}@toluca.tecnm.mx).
import pool from '../../config/db.js';
import { LAB_TZ } from '../../utils/stock.js';

const num = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const on = (v) => ['1', 'true', 'on', 'yes', 'si', 'sí'].includes(String(v || '').trim().toLowerCase());

export const mailConfig = () => {
  const port = num(process.env.SMTP_PORT, 587);
  return {
    // Interruptor general: CORREOS=on y un servidor de correo (SMTP_HOST)
    switchOn: on(process.env.CORREOS),
    enabled: on(process.env.CORREOS) && !!process.env.SMTP_HOST,
    // Al abrir el enlace del correo de la escuela, la cuenta pendiente se activa sola
    verifyActivates: !['off', 'no', 'false', '0'].includes(String(process.env.CORREO_ACTIVA_CUENTAS ?? 'on').trim().toLowerCase()),
    // A quién del personal se avisa de registros nuevos (separados por coma)
    staff: String(process.env.CORREO_PERSONAL || '').split(',').map((x) => x.trim()).filter((x) => EMAIL_RE.test(x)),
    host: process.env.SMTP_HOST || '',
    port,
    secure: process.env.SMTP_SECURE ? on(process.env.SMTP_SECURE) : port === 465,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
    pattern: process.env.STUDENT_EMAIL_PATTERN || '',
    hour: Math.min(23, Math.max(0, num(process.env.MAIL_NOTICE_HOUR, 8))),
    labName: process.env.MAIL_LAB_NAME || 'Laboratorio de Redes',
  };
};

export const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

/** Correo al que se avisa a un alumno, o null. */
export function emailFor(student, cfg = mailConfig()) {
  if (!student || student.email_notices === false) return null;
  if (student.email && EMAIL_RE.test(student.email)) return student.email;
  if (cfg.pattern && student.control_number) {
    const e = cfg.pattern.replaceAll('{control}', String(student.control_number).trim());
    return EMAIL_RE.test(e) ? e : null;
  }
  return null;
}

let transport = null;
let transportKey = '';
async function getTransport(cfg) {
  const key = JSON.stringify([cfg.host, cfg.port, cfg.secure, cfg.user, cfg.pass]);
  if (transport && key === transportKey) return transport;
  let nodemailer;
  try {
    nodemailer = (await import('nodemailer')).default;
  } catch {
    throw new Error('Falta el paquete "nodemailer" (requiere Node 20 o más nuevo). Corre "npm install" en backend.');
  }
  transport = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
  transportKey = key;
  return transport;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtWhen = (d) => new Date(d).toLocaleString('es-MX', { timeZone: LAB_TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const fmtHour = (d) => new Date(d).toLocaleTimeString('es-MX', { timeZone: LAB_TZ, hour: '2-digit', minute: '2-digit' });

/** Arma el correo de un aviso. Exportado para las pruebas. */
export function buildNotice(kind, loan, cfg = mailConfig()) {
  const first = String(loan.name || '').trim().split(/\s+/)[0] || '';
  const items = (loan.items || []).map((i) => `${i.q} × ${i.n}`);
  const subject = kind === 'due_today'
    ? `Hoy vence tu préstamo del ${cfg.labName}`
    : `Tu préstamo del ${cfg.labName} ya venció`;
  const lead = kind === 'due_today'
    ? `Hoy a las ${fmtHour(loan.due_date)} vence el material que pediste prestado:`
    : `El material que pediste prestado debía devolverse el ${fmtWhen(loan.due_date)} y todavía aparece sin devolver:`;
  const close = kind === 'due_today'
    ? 'Devuélvelo al laboratorio antes de esa hora. Si ya lo entregaste, ignora este mensaje.'
    : 'Pasa a devolverlo lo antes posible. Si ya lo entregaste, avisa al personal del laboratorio para que lo registren.';
  const text = [
    `Hola${first ? ` ${first}` : ''}:`, '', lead, ...items.map((i) => `  • ${i}`), '', close, '',
    `Préstamo #${loan.id} · ${cfg.labName}`,
    'Este correo se envió automáticamente; no es necesario responderlo.',
  ].join('\n');
  const color = kind === 'due_today' ? '#7a5a00' : '#8f1d1d';
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2f2;font-family:Segoe UI,Arial,sans-serif;color:#2a2225">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e6dfe0">
  <div style="background:#5c1427;color:#fff;padding:16px 22px;font-weight:700;font-size:15px">${esc(cfg.labName)}</div>
  <div style="padding:22px">
    <p style="margin:0 0 12px">Hola${first ? ` ${esc(first)}` : ''}:</p>
    <p style="margin:0 0 12px;color:${color};font-weight:600">${esc(lead)}</p>
    <ul style="margin:0 0 16px;padding-left:20px">${items.map((i) => `<li style="margin:3px 0">${esc(i)}</li>`).join('')}</ul>
    <p style="margin:0 0 18px">${esc(close)}</p>
    <p style="margin:0;color:#8a7f82;font-size:12px">Préstamo #${loan.id}. Este correo se envió automáticamente; no es necesario responderlo.</p>
  </div>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendMail({ to, subject, text, html }) {
  const cfg = mailConfig();
  if (!cfg.enabled) throw new Error(cfg.switchOn ? 'Falta SMTP_HOST en backend/.env.' : 'Los correos están apagados (CORREOS=on en backend/.env para encenderlos).');
  const t = await getTransport(cfg);
  return t.sendMail({ from: cfg.from ? `"${cfg.labName}" <${cfg.from}>` : undefined, to, subject, text, html });
}

const LOAN_SQL = (where) => `
  SELECT l.id, l.due_date, s.full_name AS name, s.control_number, s.email, s.email_notices,
         COALESCE(json_agg(json_build_object('q', li.quantity - li.returned_qty, 'n', i.name) ORDER BY i.name)
                  FILTER (WHERE li.quantity > li.returned_qty), '[]') AS items
    FROM loans l
    JOIN students s ON s.id = l.student_db_id
    LEFT JOIN loan_items li ON li.loan_id = l.id
    LEFT JOIN items i ON i.id = li.item_id
   WHERE l.status <> 'returned' AND l.due_date IS NOT NULL AND ${where}
   GROUP BY l.id, s.id
   ORDER BY l.due_date
   LIMIT 50`;

/** Préstamos a los que toca avisar ahora. */
export async function pendingNotices(db = pool) {
  const dueToday = await db.query(LOAN_SQL(`
        l.due_date > NOW()
    AND (l.due_date AT TIME ZONE $1)::date = (NOW() AT TIME ZONE $1)::date
    AND NOT EXISTS (SELECT 1 FROM loan_email_notices n WHERE n.loan_id = l.id AND n.kind = 'due_today')`), [LAB_TZ]);
  // Vencidos hace más de 30 min y menos de 7 días (los viejos no se reavisan)
  const overdue = await db.query(LOAN_SQL(`
        l.due_date < NOW() - INTERVAL '30 minutes'
    AND l.due_date > NOW() - INTERVAL '7 days'
    AND NOT EXISTS (SELECT 1 FROM loan_email_notices n WHERE n.loan_id = l.id AND n.kind = 'overdue')`));
  return [
    ...dueToday.rows.map((l) => ({ kind: 'due_today', loan: l })),
    ...overdue.rows.map((l) => ({ kind: 'overdue', loan: l })),
  ];
}

const localHour = () => parseInt(new Intl.DateTimeFormat('en-US', { timeZone: LAB_TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date()), 10);

let busy = false;
/** Envía los avisos pendientes. Devuelve { sent, failed, skipped }. */
export async function sendPendingNotices({ force = false } = {}) {
  const cfg = mailConfig();
  const r = { sent: 0, failed: 0, skipped: 0 };
  if (!cfg.enabled || busy) return r;
  if (!force && localHour() < cfg.hour) return r; // nada de correos de madrugada
  busy = true;
  try {
    for (const { kind, loan } of await pendingNotices()) {
      const to = emailFor(loan, cfg);
      // Se aparta primero: si dos revisiones coinciden, solo una lo manda
      const claim = await pool.query(
        `INSERT INTO loan_email_notices (loan_id, kind, to_email, error) VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING RETURNING loan_id`,
        [loan.id, kind, to, to ? null : 'Sin correo']);
      if (!claim.rows.length) continue;
      if (!to) { r.skipped++; continue; }
      try {
        await sendMail({ to, ...buildNotice(kind, loan, cfg) });
        r.sent++;
      } catch (err) {
        r.failed++;
        await pool.query('UPDATE loan_email_notices SET error = $3 WHERE loan_id = $1 AND kind = $2',
          [loan.id, kind, String(err.message || err).slice(0, 500)]);
      }
    }
  } finally {
    busy = false;
  }
  return r;
}

export async function mailStatus() {
  const cfg = mailConfig();
  const counts = (await pool.query(`
    SELECT COUNT(*) FILTER (WHERE error IS NULL)::int AS sent,
           COUNT(*) FILTER (WHERE error IS NOT NULL AND error <> 'Sin correo')::int AS failed,
           COUNT(*) FILTER (WHERE error = 'Sin correo')::int AS no_email
      FROM loan_email_notices WHERE sent_at > NOW() - INTERVAL '7 days'`)).rows[0];
  const lastError = (await pool.query(`
    SELECT sent_at, error FROM loan_email_notices
     WHERE error IS NOT NULL AND error <> 'Sin correo' ORDER BY sent_at DESC LIMIT 1`)).rows[0] || null;
  const withEmail = (await pool.query(`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE email IS NOT NULL AND email <> '' AND email_notices)::int AS own,
           COUNT(*) FILTER (WHERE NOT email_notices)::int AS opted_out
      FROM students WHERE status = 'active'`)).rows[0];
  const recent = (await pool.query(
    `SELECT m.to_email, m.kind, m.subject, m.status, m.error, m.created_at, s.full_name AS student_name
       FROM mail_log m LEFT JOIN students s ON s.id = m.student_id ORDER BY m.created_at DESC LIMIT 25`)).rows;
  return {
    enabled: cfg.enabled,
    switch_on: cfg.switchOn,
    has_smtp: !!cfg.host,
    verify_activates: cfg.verifyActivates,
    staff_emails: cfg.staff.length,
    recent,
    host: cfg.host,
    port: cfg.port,
    from: cfg.from,
    pattern: cfg.pattern,
    hour: cfg.hour,
    last7days: counts,
    lastError,
    students: withEmail,
  };
}

export function startMailNotices(everyMs = 10 * 60 * 1000) {
  const cfg = mailConfig();
  if (!cfg.enabled) return;
  console.log(`✉️  Avisos de devolución por correo activos (desde las ${cfg.hour}:00, vía ${cfg.host}).`);
  const run = () => sendPendingNotices()
    .then((r) => { if (r.sent || r.failed) console.log(`✉️  Avisos enviados: ${r.sent}${r.failed ? `, fallaron ${r.failed}` : ''}`); })
    .catch((err) => console.error('⚠️  Avisos por correo:', err.message));
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, everyMs).unref();
}

/**
 * Manda un correo y lo anota en mail_log. Nunca lanza error: un correo que no
 * sale no debe tumbar la acción que lo provocó (activar, aprobar, etc.).
 * → true si salió.
 */
export async function deliver({ to, kind, studentId = null, subject, text, html }) {
  if (!mailConfig().enabled || !to) return false;
  try {
    await sendMail({ to, subject, text, html });
    await pool.query('INSERT INTO mail_log (to_email, kind, subject, student_id) VALUES ($1,$2,$3,$4)', [to, kind, subject, studentId]).catch(() => {});
    return true;
  } catch (err) {
    await pool.query(`INSERT INTO mail_log (to_email, kind, subject, student_id, status, error) VALUES ($1,$2,$3,$4,'failed',$5)`,
      [to, kind, subject, studentId, String(err.message || err).slice(0, 500)]).catch(() => {});
    return false;
  }
}
