// Pestaña "Avisos por correo": estado de la configuración SMTP y prueba de envío.
import { useEffect, useState } from 'react';
import { Mail, Send, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import Button from '../../components/ui/Button';
import { mailAPI } from '../../api/mail';

const ENV_SAMPLE = `CORREOS=on
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=laboratorio.redes@gmail.com
SMTP_PASS=contraseña-de-aplicación
MAIL_FROM=laboratorio.redes@gmail.com
# Si los alumnos tienen correo de la escuela con su número de control:
STUDENT_EMAIL_PATTERN=L{control}@toluca.tecnm.mx
# Correos del personal que reciben aviso de cada registro nuevo
CORREO_PERSONAL=laboratorio.redes@toluca.tecnm.mx`;

// Qué manda el sistema cuando los correos están encendidos
const WHAT = [
  ['Al registrarse', 'Enlace a su correo de la escuela para confirmar que es suyo. Al abrirlo la cuenta se activa sola, sin ir al laboratorio.'],
  ['Cuenta activa', 'Bienvenida con la dirección del portal.'],
  ['Olvidó su contraseña', 'Enlace para que ponga una nueva él mismo (sirve 1 hora).'],
  ['Cuenta creada por el personal', 'Sus datos y una contraseña provisional que cambia al entrar.'],
  ['Pedidos', 'Cuando se aprueba o se rechaza.'],
  ['Préstamos', 'El día que vence y si se le pasa la fecha.'],
  ['Seguridad', 'Aviso cuando se cambia su contraseña.'],
];
const KIND = { verify: 'Confirmar correo', welcome: 'Bienvenida', created: 'Cuenta creada', reset: 'Enlace de contraseña', temp_password: 'Contraseña provisional',
  password_changed: 'Contraseña cambiada', order_approved: 'Pedido aprobado', order_rejected: 'Pedido rechazado', staff_new_student: 'Aviso al personal' };

export default function MailTab() {
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);

  const load = () => mailAPI.status().then(setSt).catch((e) => setError(e?.error || 'No se pudo cargar.'));
  useEffect(() => { load(); }, []);

  const test = async (e) => {
    e.preventDefault();
    setBusy('test'); setMsg(null);
    try { await mailAPI.test(to.trim()); setMsg({ ok: `Correo de prueba enviado a ${to.trim()}. Revisa también la carpeta de spam.` }); }
    catch (err) { setMsg({ error: err?.error || 'No se pudo enviar.' }); }
    finally { setBusy(''); }
  };
  const run = async () => {
    setBusy('run'); setMsg(null);
    try {
      const r = await mailAPI.run();
      const parts = [`${r.sent} enviados`];
      if (r.failed) parts.push(`${r.failed} fallaron`);
      if (r.skipped) parts.push(`${r.skipped} sin correo`);
      setMsg({ ok: r.sent || r.failed || r.skipped ? `Listo: ${parts.join(', ')}.` : 'No había avisos pendientes.' });
      load();
    } catch (err) { setMsg({ error: err?.error || 'No se pudo revisar.' }); }
    finally { setBusy(''); }
  };

  if (error) return <div className="mail-msg error"><AlertCircle size={18} /> <span>{error}</span></div>;
  if (!st) return <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>;

  return (
    <div className="mail-tab">
      <div className={`mail-state ${st.enabled ? 'is-on' : ''}`}>
        <span className="mail-state-icon"><Mail size={22} /></span>
        <div>
          <strong>{st.enabled ? 'Los correos están encendidos' : 'Los correos están apagados'}</strong>
          <p>
            {st.enabled
              ? <>Salen por <code>{st.host}:{st.port}</code>. Los avisos de devolución salen desde las {st.hour}:00.{st.verify_activates ? ' Al confirmar su correo, la cuenta del alumno se activa sola.' : ''}</>
              : st.switch_on
                ? <>Está puesto <code>CORREOS=on</code>, pero falta el servidor de correo (<code>SMTP_HOST</code>) en <code>backend/.env</code>.</>
                : <>Ya están programados. Para encenderlos, pon <code>CORREOS=on</code> y los datos de un correo en <code>backend/.env</code> y reinicia el sistema. Mientras tanto todo funciona como hasta ahora.</>}
          </p>
        </div>
      </div>

      <div className="mail-what">
        {WHAT.map(([t, d]) => <div key={t}><strong>{t}</strong><span>{d}</span></div>)}
      </div>

      {!st.enabled && (
        <div className="mail-howto">
          <p>Ejemplo con una cuenta de Gmail del laboratorio (en Gmail la contraseña es una <strong>contraseña de aplicación</strong>, no la normal):</p>
          <pre>{ENV_SAMPLE}</pre>
        </div>
      )}

      {st.enabled && (
        <>
          <div className="mail-facts">
            <div><span>Avisos de devolución (7 días)</span><strong>{st.last7days.sent}</strong></div>
            <div className={st.last7days.failed ? 'warn' : ''}><span>Avisos que fallaron</span><strong>{st.last7days.failed}</strong></div>
            <div><span>Sin correo</span><strong>{st.last7days.no_email}</strong></div>
            <div><span>Alumnos con correo propio</span><strong>{st.students.own} de {st.students.total}</strong></div>
          </div>
          <p className="form-hint">
            {st.pattern
              ? <>A quien no puso correo en su perfil se le escribe a <code>{st.pattern}</code>.</>
              : <>Solo reciben avisos los alumnos que pusieron su correo en <em>Mi cuenta</em>. Con <code>STUDENT_EMAIL_PATTERN</code> se puede usar el correo de la escuela.</>}
            {st.students.opted_out > 0 && <> {st.students.opted_out} desactivaron los avisos.</>}
          </p>
          {st.lastError && (
            <div className="mail-msg error">
              <AlertCircle size={18} />
              <span>Último error ({new Date(st.lastError.sent_at).toLocaleString('es-MX')}): {st.lastError.error}</span>
            </div>
          )}
          <form className="mail-test" onSubmit={test}>
            <input className="form-input" type="email" placeholder="correo para la prueba" value={to} onChange={(e) => setTo(e.target.value)} required />
            <Button type="submit" variant="secondary" loading={busy === 'test'} icon={<Send size={15} />}>Enviar prueba</Button>
            <Button type="button" variant="secondary" loading={busy === 'run'} icon={<RefreshCw size={15} />} onClick={run}>Revisar avisos ahora</Button>
          </form>
        </>
      )}
      {st.recent?.length > 0 && (
        <div className="mail-log">
          <strong>Últimos correos</strong>
          <ul>
            {st.recent.map((m, i) => (
              <li key={i} className={m.status === 'failed' ? 'bad' : ''}>
                <span>{KIND[m.kind] || m.kind}</span>
                <span>{m.student_name || m.to_email}</span>
                <span>{new Date(m.created_at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{m.status === 'failed' ? ` · no salió: ${m.error || ''}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {msg?.ok && <div className="mail-msg ok"><CheckCircle2 size={18} /> <span>{msg.ok}</span></div>}
      {msg?.error && <div className="mail-msg error"><AlertCircle size={18} /> <span>{msg.error}</span></div>}
    </div>
  );
}
