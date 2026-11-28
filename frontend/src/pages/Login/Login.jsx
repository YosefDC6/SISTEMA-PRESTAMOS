import { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Network, Eye, EyeOff, ShieldAlert, Clock, Lock, ShieldCheck } from 'lucide-react';
import Button from '../../components/ui/Button';
import SavedAccounts from '../../components/SavedAccounts';
import { getRememberChoice, setRememberChoice } from '../../utils/session';
import { serverAPI } from '../../api/server';
import './Login.css';

export default function Login() {
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [device, setDevice] = useState(null); // equipo sin autorizar: { code, device, error }
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(() => getRememberChoice('staff'));
  const { login, sessionEndedReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pwdRef = useRef(null);
  // Conexión segura: fuera de la PC del servidor, el personal entra solo por https
  const [secure, setSecure] = useState(null);
  useEffect(() => { serverAPI.secure().then(setSecure).catch(() => {}); }, []);
  const needHttps = secure?.required && !secure.secure && !secure.local;
  // Regresar a la página que se estaba viendo cuando se pidió iniciar sesión
  const from = typeof location.state?.from === 'string' && !location.state.from.startsWith('/student')
    ? location.state.from : '/';

  const pickAccount = (username) => {
    setForm({ username, password: '' });
    setError('');
    if (username) setTimeout(() => pwdRef.current?.focus(), 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setDevice(null);
    setLoading(true);
    try {
      setRememberChoice('staff', remember);
      await login(form.username.trim(), form.password, remember);
      navigate(from, { replace: true });
    } catch (err) {
      if (err?.code === 'HTTPS_REQUIRED') setSecure((s) => ({ ...(s || {}), required: true, secure: false, local: false, url: err.https_url }));
      else if (err?.code === 'DEVICE_PENDING' || err?.code === 'DEVICE_REVOKED') setDevice(err);
      else setError(err?.error || 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-bg" aria-hidden="true">
        <svg className="login-network-svg" viewBox="0 0 800 600" fill="none">
          <circle cx="100" cy="150" r="6" fill="rgba(231, 187, 92, 0.3)"/>
          <circle cx="300" cy="80" r="4" fill="rgba(254, 236, 155, 0.4)"/>
          <circle cx="500" cy="200" r="6" fill="rgba(231, 210, 92, 0.2)"/>
          <circle cx="650" cy="100" r="5" fill="rgba(254, 239, 155, 0.3)"/>
          <circle cx="750" cy="300" r="4" fill="rgba(231, 194, 92, 0.25)"/>
          <circle cx="200" cy="400" r="5" fill="rgba(236, 254, 155, 0.2)"/>
          <circle cx="400" cy="450" r="6" fill="rgba(231, 182, 92, 0.3)"/>
          <circle cx="600" cy="500" r="4" fill="rgba(254, 247, 155, 0.35)"/>
          <line x1="100" y1="150" x2="300" y2="80" stroke="rgba(231, 194, 92, 0.15)" strokeWidth="1.5"/>
          <line x1="300" y1="80" x2="500" y2="200" stroke="rgba(229, 231, 92, 0.12)" strokeWidth="1.5"/>
          <line x1="500" y1="200" x2="650" y2="100" stroke="rgba(231, 206, 92, 0.1)" strokeWidth="1.5"/>
          <line x1="650" y1="100" x2="750" y2="300" stroke="rgba(210, 231, 92, 0.12)" strokeWidth="1.5"/>
          <line x1="100" y1="150" x2="200" y2="400" stroke="rgba(231, 199, 92, 0.1)" strokeWidth="1.5"/>
          <line x1="200" y1="400" x2="400" y2="450" stroke="rgba(231, 199, 92, 0.12)" strokeWidth="1.5"/>
          <line x1="400" y1="450" x2="600" y2="500" stroke="rgba(222, 231, 92, 0.1)" strokeWidth="1.5"/>
          <line x1="500" y1="200" x2="400" y2="450" stroke="rgba(231, 210, 92, 0.08)" strokeWidth="1.5"/>
          <line x1="750" y1="300" x2="600" y2="500" stroke="rgba(231, 182, 92, 0.1)" strokeWidth="1.5"/>
        </svg>
      </div>

      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-icon">
            <Network size={28} />
          </div>
          <div>
            <h1 className="login-title">Laboratorio de Redes</h1>
            <p className="login-subtitle">Sistema de Inventario - Inicio de Sesion</p>
          </div>
        </div>

        {sessionEndedReason && <div className="session-ended-note">{sessionEndedReason}</div>}
        <SavedAccounts area="staff" selected={form.username} onPick={pickAccount} />

        {needHttps ? (
          <div className="login-https" role="alert">
            <Lock size={22} />
            <div>
              <strong>Entra por la conexión segura</strong>
              <p>
                Por seguridad, el panel del personal solo se abre con https: así tu contraseña no viaja
                sin cifrar por el Wi-Fi del laboratorio.
              </p>
              <a className="btn btn-primary login-btn" href={secure.url}>Abrir la versión segura</a>
              {secure.active && (
                <p className="login-https-first">
                  ¿Primera vez en este equipo? <Link to="/conexion-segura">Instala el certificado del laboratorio</Link> (una sola vez).
                </p>
              )}
            </div>
          </div>
        ) : (
        <form className="login-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Usuario</label>
            <input
              id="username"
              className="form-input"
              type="text"
              placeholder="nombre de usuario"
              value={form.username}
              onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
              autoComplete="username"
              autoFocus
            />
          </div>

          <div className="form-group">
            <label className="form-label">Contraseña</label>
            <div className="login-pwd-wrap">
              <input
                id="password"
                ref={pwdRef}
                className="form-input"
                type={showPwd ? 'text' : 'password'}
                placeholder="••••••••"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                autoComplete="current-password"
              />
              <button type="button" className="login-pwd-toggle" onClick={() => setShowPwd(s => !s)}>
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="remember-row">
            <label>
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
              Mantener la sesión iniciada en este equipo
            </label>
            <span className="remember-hint">Sigue abierta aunque cierres la página y tu cuenta queda en la lista de este equipo. No lo marques en equipos compartidos.</span>
          </div>

          {error && <div className="login-error">{error}</div>}
          {device && (
            <div className={`login-device ${device.code === 'DEVICE_REVOKED' ? 'revoked' : ''}`} role="alert">
              {device.code === 'DEVICE_REVOKED' ? <ShieldAlert size={20} /> : <Clock size={20} />}
              <div>
                <strong>{device.code === 'DEVICE_REVOKED' ? 'Equipo bloqueado' : 'Equipo pendiente de autorización'}</strong>
                <p>{device.error}</p>
                {device.device && <small>Este equipo aparece como «{device.device}».</small>}
              </div>
            </div>
          )}

          <Button type="submit" loading={loading} className="login-btn">
            {device?.code === 'DEVICE_PENDING' ? 'Ya lo aprobaron: entrar' : 'Iniciar sesión'}
          </Button>
        </form>
        )}
        {secure?.secure && (
          <p className="login-secure-note"><ShieldCheck size={14} /> Conexión segura (https)</p>
        )}
        {secure?.active && !secure.secure && secure.local && (
          <p className="login-secure-note muted">
            Estás en la computadora del servidor. Para los demás equipos del personal: <Link to="/conexion-segura">conexión segura</Link>.
          </p>
        )}

        <p className="login-footer-note">Acceso restringido — solo personal autorizado en equipos aprobados</p>
        <p className="login-student-link">¿Eres estudiante? <Link to="/student/login">Entra al portal de estudiantes</Link></p>
      </div>
    </div>
  );
}
