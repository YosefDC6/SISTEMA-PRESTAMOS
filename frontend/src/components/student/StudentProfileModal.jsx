// Perfil del alumno: sus datos, cambiar contraseña, "mantener la sesión
// iniciada" y los dispositivos donde tiene la sesión abierta.
import { useCallback, useEffect, useState } from 'react';
import {
  User, KeyRound, MonitorSmartphone, Smartphone, Monitor, Eye, EyeOff, LogOut, Check, Mail,
} from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { useAuth } from '../../context/AuthContext';
import { studentsAPI } from '../../api/students';
import { saveToken, isRemembered } from '../../utils/session';
import './StudentProfile.css';
import PasswordRules from '../ui/PasswordRules';
import { passwordProblem } from '../../utils/passwordRules';

const TABS = [
  { id: 'profile', label: 'Mi perfil', icon: User },
  { id: 'password', label: 'Contraseña', icon: KeyRound },
  { id: 'sessions', label: 'Dispositivos', icon: MonitorSmartphone },
];

const fmt = (d, withTime = true) => (d ? new Date(d).toLocaleString('es-MX', {
  day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
}) : '—');

function ago(d) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));
  if (min < 2) return 'activo ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.floor(h / 24);
  return days === 1 ? 'ayer' : `hace ${days} días`;
}

const isPhone = (name = '') => /Android|iPhone|iPad/.test(name);

// ── Mi perfil ────────────────────────────────────────────────────────
function ProfileTab() {
  const { user, token } = useAuth();
  const [me, setMe] = useState(null);
  useEffect(() => { studentsAPI.getMe(token).then(setMe).catch(() => {}); }, [token]);
  const d = me || user || {};
  const rows = [
    ['Nombre completo', d.full_name],
    ['Número de control', d.control_number, true],
    ['Carrera', d.career],
    ['Grupo', d.group_name],
    ['Cuenta creada', me ? fmt(me.created_at, false) : null],
    ['Último inicio de sesión', me ? fmt(me.last_login) : null],
  ];
  return (
    <div className="sp-section">
      <div className="sp-identity">
        <div className="sp-avatar">{initials(d.full_name)}</div>
        <div>
          <strong>{d.full_name}</strong>
          <span>{d.control_number}</span>
        </div>
      </div>
      <dl className="sp-data">
        {rows.map(([k, v, mono]) => (
          <div key={k}><dt>{k}</dt><dd className={mono ? 'mono' : ''}>{v || '—'}</dd></div>
        ))}
      </dl>
      {me && (
        <div className="sp-stats">
          <div><span>{me.open_loans}</span>material sin devolver</div>
          <div className={me.overdue_loans ? 'warn' : ''}><span>{me.overdue_loans}</span>préstamos vencidos</div>
        </div>
      )}
      <p className="sp-hint">Si algún dato está mal, pídele al personal del laboratorio que lo corrija.</p>
      {me?.mail_enabled && <EmailNotices me={me} onSaved={(r) => setMe((m) => ({ ...m, ...r }))} />}
    </div>
  );
}

// Correo al que llegan los avisos de "hoy vence" y "ya venció"
function EmailNotices({ me, onSaved }) {
  const [email, setEmail] = useState(me.email || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (next = {}) => {
    setSaving(true); setMsg(null);
    try {
      const r = await studentsAPI.updateEmail(next.email ?? email, next.email_notices ?? me.email_notices);
      onSaved(r); setEmail(r.email || '');
      setMsg({ ok: next.email_notices === undefined ? 'Correo guardado.' : (r.email_notices ? 'Avisos activados.' : 'Avisos desactivados.') });
    } catch (e) { setMsg({ error: e?.error || 'No se pudo guardar.' }); }
    finally { setSaving(false); }
  };
  const changed = (email.trim().toLowerCase()) !== (me.email || '');
  return (
    <div className="sp-mail">
      <label className="sp-switch">
        <span>
          <strong><Mail size={15} /> Avisos por correo</strong>
          <small>Te escribimos el día que vence tu préstamo y si se te pasa la fecha.</small>
        </span>
        <input type="checkbox" checked={me.email_notices} disabled={saving} onChange={(e) => save({ email_notices: e.target.checked })} />
        <i aria-hidden="true" />
      </label>
      {me.email_notices && (
        <form className="sp-mail-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input className="form-input" type="email" inputMode="email" autoComplete="email" placeholder="tu correo (opcional)"
            value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" size="sm" loading={saving} disabled={!changed}>Guardar</Button>
        </form>
      )}
      {me.email_notices && (
        <p className="sp-hint">
          {me.effective_email
            ? <>Los avisos llegan a <strong>{me.effective_email}</strong>{!me.email ? ' (tu correo de la escuela)' : ''}.</>
            : 'Escribe tu correo para recibir los avisos.'}
        </p>
      )}
      {msg?.error && <div className="sp-msg error">{msg.error}</div>}
      {msg?.ok && <div className="sp-msg ok"><Check size={15} /> {msg.ok}</div>}
    </div>
  );
}

// ── Contraseña ───────────────────────────────────────────────────────
function PasswordTab() {
  const { updateToken, user } = useAuth();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (form.next !== form.confirm) return setMsg({ error: 'La contraseña nueva y la confirmación no coinciden.' });
    const problem = passwordProblem(form.next, { username: user?.control_number, name: user?.full_name });
    if (problem) return setMsg({ error: problem });
    setSaving(true);
    try {
      const r = await studentsAPI.changePassword(form.current, form.next);
      if (r.token) updateToken(r.token, 'student');
      setForm({ current: '', next: '', confirm: '' });
      setMsg({ ok: r.message || 'Contraseña actualizada.' });
    } catch (err) {
      setMsg({ error: err?.error || 'No se pudo cambiar la contraseña.' });
    } finally { setSaving(false); }
  };

  const field = (k, label, auto) => (
    <div className="form-group">
      <label className="form-label" htmlFor={`sp-${k}`}>{label}</label>
      <input id={`sp-${k}`} className="form-input" type={show ? 'text' : 'password'} value={form[k]}
        onChange={set(k)} autoComplete={auto} required />
    </div>
  );

  return (
    <form className="sp-section" onSubmit={submit}>
      {field('current', 'Contraseña actual', 'current-password')}
      {field('next', 'Contraseña nueva', 'new-password')}
      <PasswordRules value={form.next} />
      {field('confirm', 'Confirma la contraseña nueva', 'new-password')}
      <button type="button" className="sp-link" onClick={() => setShow((s) => !s)}>
        {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? 'Ocultar' : 'Mostrar'} contraseñas
      </button>
      <p className="sp-hint">Al cambiarla se cierra tu sesión en los demás dispositivos.</p>
      {msg?.error && <div className="sp-msg error">{msg.error}</div>}
      {msg?.ok && <div className="sp-msg ok"><Check size={15} /> {msg.ok}</div>}
      <Button type="submit" loading={saving}>Cambiar contraseña</Button>
    </form>
  );
}

// ── Sesión y dispositivos ────────────────────────────────────────────
function SessionsTab() {
  const { updateToken } = useAuth();
  const [remember, setRemember] = useState(() => isRemembered('student'));
  const [sessions, setSessions] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => studentsAPI.sessions().then(setSessions).catch((e) => setError(e?.error || 'No se pudieron cargar.')), []);
  useEffect(() => { load(); }, [load]);

  const toggleRemember = async () => {
    const next = !remember;
    setBusy('remember'); setError('');
    try {
      const r = await studentsAPI.setRemember(next);
      saveToken('student', r.token, r.remember); // guarda el token donde corresponde
      updateToken(r.token, 'student');
      setRemember(r.remember);
      load();
    } catch (e) { setError(e?.error || 'No se pudo cambiar.'); }
    finally { setBusy(null); }
  };

  const close = async (s) => {
    setBusy(s.id); setError('');
    try { await studentsAPI.closeSession(s.id); await load(); } catch (e) { setError(e?.error || 'No se pudo cerrar.'); }
    finally { setBusy(null); }
  };
  const closeOthers = async () => {
    if (!window.confirm('¿Cerrar tu sesión en todos los demás dispositivos?')) return;
    setBusy('others'); setError('');
    try { await studentsAPI.closeOtherSessions(); await load(); } catch (e) { setError(e?.error || 'No se pudo cerrar.'); }
    finally { setBusy(null); }
  };

  const others = (sessions || []).filter((s) => !s.current);

  return (
    <div className="sp-section">
      <label className="sp-switch">
        <span>
          <strong>Mantener la sesión iniciada</strong>
          <small>En este dispositivo, tu sesión sigue abierta aunque cierres la página (hasta 30 días). Desactívalo en computadoras del laboratorio o prestadas.</small>
        </span>
        <input type="checkbox" checked={remember} disabled={busy === 'remember'} onChange={toggleRemember} />
        <i aria-hidden="true" />
      </label>

      <div className="sp-subhead">
        <strong>Dispositivos con tu sesión abierta</strong>
        {others.length > 0 && (
          <button type="button" className="sp-link danger" onClick={closeOthers} disabled={busy === 'others'}>
            <LogOut size={14} /> Cerrar en los demás
          </button>
        )}
      </div>
      {error && <div className="sp-msg error">{error}</div>}
      {!sessions ? (
        <p className="sp-hint">Cargando…</p>
      ) : (
        <ul className="sp-devices">
          {sessions.map((s) => {
            const Icon = isPhone(s.name) ? Smartphone : Monitor;
            return (
              <li key={s.id} className={s.current ? 'current' : ''}>
                <span className="sp-device-icon"><Icon size={18} /></span>
                <span className="sp-device-text">
                  <strong>{s.name}{s.current && <em>Este dispositivo</em>}</strong>
                  <small>
                    {s.current ? 'Activo ahora' : ago(s.last_seen_at)} · IP {s.ip || '—'}
                    {' · '}{s.remember ? 'sesión mantenida' : 'se cierra al salir'}
                  </small>
                  <small>Inició sesión el {fmt(s.created_at)}</small>
                </span>
                {!s.current && (
                  <button type="button" className="sp-device-close" onClick={() => close(s)} disabled={busy === s.id}>
                    Cerrar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="sp-hint">Si ves un dispositivo que no reconoces, ciérralo y cambia tu contraseña.</p>
    </div>
  );
}

export const initials = (name = '') =>
  String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';

export default function StudentProfileModal({ open, tab, onTab, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="Mi cuenta" size="md">
      <div className="sp-tabs" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            className={`sp-tab${tab === id ? ' active' : ''}`} onClick={() => onTab(id)}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>
      {tab === 'profile' && <ProfileTab />}
      {tab === 'password' && <PasswordTab />}
      {tab === 'sessions' && <SessionsTab />}
    </Modal>
  );
}
