import { useState, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Eye, EyeOff, GraduationCap } from 'lucide-react';
import { studentsAPI } from '../../api/students';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import SavedAccounts from '../../components/SavedAccounts';
import { getRememberChoice, setRememberChoice } from '../../utils/session';
import './StudentAuth.css';

function ResetRequestModal({ open, onClose }) {
  const [controlNum, setControlNum] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await studentsAPI.requestReset(controlNum.trim());
      setSuccess(res.message || 'Solicitud enviada con éxito.');
    } catch (err) {
      setError(err?.error || err?.response?.data?.error || 'Error al enviar la solicitud. Verifica el número de control.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Solicitar restablecimiento"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        {!success && <Button form="student-reset-form" type="submit" loading={loading}>Enviar solicitud</Button>}
      </>}>
      {success ? (
        <p style={{ color: 'var(--color-available)', fontSize: '0.9rem', lineHeight: '1.5', margin: 0 }}>
          {success}
        </p>
      ) : (
        <form id="student-reset-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: 0 }}>
            Ingresa tu número de control para registrar una solicitud de restablecimiento con el administrador.
          </p>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Número de Control *</label>
            <input
              className="form-input"
              type="text"
              required
              placeholder="Ej. 20400123"
              value={controlNum}
              onChange={e => setControlNum(e.target.value)}
            />
          </div>
          {error && <div className="error-text" style={{ fontSize: '0.8rem' }}>{error}</div>}
        </form>
      )}
    </Modal>
  );
}

export default function StudentLogin() {
  const [form, setForm] = useState({ control_number: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [remember, setRemember] = useState(() => getRememberChoice('student'));
  const { loginStudent, sessionEndedReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pwdRef = useRef(null);
  const from = typeof location.state?.from === 'string' && location.state.from.startsWith('/student/')
    ? location.state.from : '/student/dashboard';

  const pickAccount = (control_number) => {
    setForm({ control_number, password: '' });
    setError('');
    if (control_number) setTimeout(() => pwdRef.current?.focus(), 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      setRememberChoice('student', remember);
      await loginStudent(form.control_number.trim(), form.password, remember);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err?.error || 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sauth-page">
      {/* Animated background */}
      <div className="sauth-bg" aria-hidden="true">
        <div className="sauth-blob sauth-blob-1" />
        <div className="sauth-blob sauth-blob-2" />
        <div className="sauth-blob sauth-blob-3" />
      </div>

      <div className="sauth-card">
        <div className="sauth-logo">
          <div className="sauth-logo-icon">
            <GraduationCap size={28} />
          </div>
          <div>
            <h1 className="sauth-title">Portal Estudiantil</h1>
            <p className="sauth-subtitle">Laboratorio de Redes — Acceso alumnos</p>
          </div>
        </div>

        {sessionEndedReason && <div className="session-ended-note">{sessionEndedReason}</div>}
        <SavedAccounts area="student" theme="student" selected={form.control_number} onPick={pickAccount} />

        <form className="sauth-form" onSubmit={handleSubmit}>
          <div className="sauth-form-group">
            <label className="sauth-label">Número de Control</label>
            <input
              id="control_number"
              className="sauth-input"
              type="text"
              placeholder="Ej. 20400123"
              value={form.control_number}
              onChange={e => setForm(f => ({ ...f, control_number: e.target.value }))}
              autoComplete="username"
              autoFocus
              required
            />
          </div>

          <div className="sauth-form-group">
            <label className="sauth-label">Contraseña</label>
            <div className="sauth-pwd-wrap">
              <input
                id="password"
                ref={pwdRef}
                className="sauth-input"
                type={showPwd ? 'text' : 'password'}
                placeholder="••••••••"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                autoComplete="current-password"
                required
              />
              <button type="button" className="sauth-pwd-toggle" onClick={() => setShowPwd(s => !s)}>
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="remember-row saved-accounts--student">
            <label>
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
              Mantener la sesión iniciada
            </label>
            <span className="remember-hint">Sigue abierta aunque cierres la página. No lo marques en las computadoras del laboratorio.</span>
          </div>

          {error && <div className="sauth-error">{error}</div>}

          <button type="submit" className="sauth-btn" disabled={loading}>
            {loading ? <span className="sauth-spinner" /> : 'Iniciar sesión'}
          </button>
        </form>

        <p className="sauth-footer">
          ¿No tienes cuenta?{' '}
          <Link to="/student/register" className="sauth-link">Regístrate aquí</Link>
        </p>
        <p className="sauth-footer" style={{ marginTop: 8 }}>
          ¿Olvidaste tu contraseña?{' '}
          <button type="button" className="sauth-link-btn" onClick={() => setResetOpen(true)}>
            Restablecer aquí
          </button>
        </p>
      </div>

      <ResetRequestModal open={resetOpen} onClose={() => setResetOpen(false)} />
    </div>
  );
}
