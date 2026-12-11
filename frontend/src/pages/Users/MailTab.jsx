// Pestaña "Avisos por correo": estado de la configuración SMTP y prueba de envío.
import { useEffect, useState } from 'react';
import { Mail, Send, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import Button from '../../components/ui/Button';
import { mailAPI } from '../../api/mail';

const ENV_SAMPLE = `SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=laboratorio.redes@gmail.com
SMTP_PASS=contraseña-de-aplicación
MAIL_FROM=laboratorio.redes@gmail.com
# Si los alumnos tienen correo de la escuela con su número de control:
STUDENT_EMAIL_PATTERN=L{control}@toluca.tecnm.mx`;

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
          <strong>{st.enabled ? 'Los avisos por correo están activos' : 'Los avisos por correo están apagados'}</strong>
          <p>
            {st.enabled
              ? <>Cada préstamo de un alumno recibe un correo la mañana del día que vence (desde las {st.hour}:00) y otro si se le pasa la fecha. Se envían por <code>{st.host}:{st.port}</code>.</>
              : <>Para activarlos, agrega los datos de un correo en <code>backend/.env</code> y reinicia el sistema.</>}
          </p>
        </div>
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
            <div><span>Enviados (7 días)</span><strong>{st.last7days.sent}</strong></div>
            <div className={st.last7days.failed ? 'warn' : ''}><span>Fallaron</span><strong>{st.last7days.failed}</strong></div>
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
      {msg?.ok && <div className="mail-msg ok"><CheckCircle2 size={18} /> <span>{msg.ok}</span></div>}
      {msg?.error && <div className="mail-msg error"><AlertCircle size={18} /> <span>{msg.error}</span></div>}
    </div>
  );
}
