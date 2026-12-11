import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../api/auth';
import { Camera, User, Lock, ShieldAlert, Eye, EyeOff, CheckCircle } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';
import './ProfileModal.css';
import PasswordRules from './PasswordRules';
import { passwordProblem } from '../../utils/passwordRules';


const TABS = [
  { id: 'profile', label: 'Perfil', icon: User },
  { id: 'password', label: 'Contraseña', icon: Lock },
];

export default function ProfileModal({ open, onClose }) {
  const { user, isAdmin, updateUser, updateToken } = useAuth();
  const [activeTab, setActiveTab] = useState('profile');

  // --- PERFIL ---
  const [fullName, setFullName] = useState('');
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarData, setAvatarData] = useState(null); // base64 data URL
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState(false);
  const fileInputRef = useRef();

  // --- CONTRASEÑA ---
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState(false);

  // Reset al abrir
  useEffect(() => {
    if (!open) return;
    setActiveTab('profile');
    setFullName(user?.full_name || '');
    setAvatarPreview(user?.avatar_url || null);
    setAvatarData(null);
    setProfileError(''); setProfileSuccess(false);
    setCurrentPwd(''); setNewPwd(''); setConfirmPwd('');
    setPwdError(''); setPwdSuccess(false);
    setShowCurrent(false); setShowNew(false); setShowConfirm(false);
  }, [open, user]);

  // --- Manejo de foto ---
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('Solo se permiten archivos de imagen.');
      return;
    }
    if (file.size > 512 * 1024) {
      setProfileError('La imagen no puede superar 512 KB.');
      return;
    }
    setProfileError('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      setAvatarPreview(ev.target.result);
      setAvatarData(ev.target.result);
    };
    reader.readAsDataURL(file);
  };

  const removeAvatar = () => {
    setAvatarPreview(null);
    setAvatarData(''); // cadena vacía = eliminar
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // --- Guardar perfil ---
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!fullName.trim()) { setProfileError('El nombre no puede estar vacío.'); return; }
    setProfileLoading(true); setProfileError(''); setProfileSuccess(false);
    try {
      // avatarData === null → no cambiar; '' → eliminar; string → nueva imagen
      const payload = { full_name: fullName.trim() };
      if (avatarData !== null) payload.avatar_url = avatarData || null;
      const updated = await authAPI.updateProfile(payload);
      updateUser({ full_name: updated.full_name, avatar_url: updated.avatar_url });
      setAvatarPreview(updated.avatar_url || null);
      setAvatarData(null);
      setProfileSuccess(true);
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (err) {
      setProfileError(err?.error || err?.response?.data?.error || 'Error al guardar el perfil.');
    } finally {
      setProfileLoading(false);
    }
  };

  // --- Guardar contraseña ---
  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (newPwd !== confirmPwd) { setPwdError('Las contraseñas no coinciden.'); return; }
    const problem = passwordProblem(newPwd, { username: user?.username, name: user?.full_name });
    if (problem) { setPwdError(problem); return; }
    setPwdLoading(true); setPwdError(''); setPwdSuccess(false);
    try {
      // El servidor cierra las sesiones de otros equipos y manda un token nuevo para esta
      const res = (isAdmin && !currentPwd)
        ? await authAPI.adminResetOwnPassword(newPwd, confirmPwd) // admin sin contraseña actual → reset propio
        : await authAPI.changePassword(currentPwd, newPwd);
      updateToken(res?.token);
      setPwdSuccess(true);
      setCurrentPwd(''); setNewPwd(''); setConfirmPwd('');
      setTimeout(() => setPwdSuccess(false), 3000);
    } catch (err) {
      setPwdError(err?.error || err?.response?.data?.error || 'Error al cambiar la contraseña.');
    } finally {
      setPwdLoading(false);
    }
  };

  // Fortaleza de contraseña
  const pwdStrength = (() => {
    if (!newPwd) return null;
    let score = 0;
    if (newPwd.length >= 8) score++;
    if (newPwd.length >= 12) score++;
    if (/[A-Z]/.test(newPwd)) score++;
    if (/[0-9]/.test(newPwd)) score++;
    if (/[^A-Za-z0-9]/.test(newPwd)) score++;
    if (score <= 1) return { label: 'Débil', color: '#ef4444', width: '25%' };
    if (score <= 2) return { label: 'Regular', color: '#f59e0b', width: '50%' };
    if (score <= 3) return { label: 'Buena', color: '#3b82f6', width: '75%' };
    return { label: 'Fuerte', color: '#22c55e', width: '100%' };
  })();

  const initials = user?.full_name?.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';

  return (
    <Modal open={open} onClose={onClose} title="Mi perfil" size="lg">
      {/* Tabs */}
      <div className="profile-tabs">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`profile-tab${activeTab === id ? ' active' : ''}`}
            onClick={() => setActiveTab(id)}
            type="button"
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* TAB: PERFIL */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="profile-form">
          <div className="profile-layout">
          {/* Tarjeta con la foto y quién es */}
          <aside className="profile-card">
            <div className="profile-avatar-wrapper">
              {avatarPreview
                ? <img src={avatarPreview} alt="Avatar" className="profile-avatar-img" />
                : <div className="profile-avatar-initials">{initials}</div>
              }
              <button
                type="button"
                className="profile-avatar-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Cambiar foto"
              >
                <Camera size={14} />
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <strong className="profile-card-name">{fullName || user?.full_name}</strong>
            <span className="profile-card-role">{user?.role === 'admin' ? 'Administrador' : 'Auxiliar'} · {user?.username}</span>
            <div className="profile-avatar-actions">
              <button type="button" className="profile-link-btn" onClick={() => fileInputRef.current?.click()}>
                Cambiar foto
              </button>
              {avatarPreview && (
                <button type="button" className="profile-link-btn danger" onClick={removeAvatar}>
                  Quitar foto
                </button>
              )}
            </div>
            <span className="profile-hint">JPG, PNG o GIF, hasta 512 KB</span>
          </aside>

          <div className="profile-fields">
          <div className="form-group">
            <label className="form-label">Nombre completo</label>
            <input
              className="form-input"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              placeholder="Tu nombre completo"
              required
            />
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Usuario</label>
              <input className="form-input" value={user?.username || ''} disabled />
            </div>
            <div className="form-group">
              <label className="form-label">Rol</label>
              <input className="form-input" value={user?.role === 'admin' ? 'Administrador' : 'Auxiliar'} disabled />
            </div>
          </div>
          <p className="form-hint">El usuario y el rol solo los cambia un administrador desde Usuarios.</p>

          {profileError && <div className="error-text">{profileError}</div>}
          {profileSuccess && (
            <div className="profile-success">
              <CheckCircle size={15} /> Perfil actualizado correctamente
            </div>
          )}
          </div>
          </div>

          <div className="profile-footer">
            <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={profileLoading}>Guardar cambios</Button>
          </div>
        </form>
      )}

      {/* TAB: CONTRASEÑA */}
      {activeTab === 'password' && (
        <form onSubmit={handleSavePassword} className="profile-form">
          {isAdmin && (
            <div className="profile-admin-hint">
              <ShieldAlert size={15} />
              <span>Como administrador, puedes dejar el campo de contraseña actual en blanco para restablecerla directamente.</span>
            </div>
          )}

          {/* Contraseña actual — requerida para aux, opcional para admin */}
          <div className="form-group">
            <label className="form-label">
              Contraseña actual {isAdmin && <span className="profile-optional">(opcional para admin)</span>}
            </label>
            <div className="profile-pwd-input">
              <input
                className="form-input"
                type={showCurrent ? 'text' : 'password'}
                value={currentPwd}
                onChange={e => setCurrentPwd(e.target.value)}
                placeholder={isAdmin ? 'Dejar en blanco para omitir' : 'Tu contraseña actual'}
                required={!isAdmin}
              />
              <button type="button" className="profile-eye-btn" onClick={() => setShowCurrent(v => !v)}>
                {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="grid-2 profile-pwd-pair">
          <div className="form-group">
            <label className="form-label">Nueva contraseña</label>
            <div className="profile-pwd-input">
              <input
                className="form-input"
                type={showNew ? 'text' : 'password'}
                value={newPwd}
                onChange={e => setNewPwd(e.target.value)}
                placeholder="Nueva contraseña"
                required
              />
              <button type="button" className="profile-eye-btn" onClick={() => setShowNew(v => !v)}>
                {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <PasswordRules value={newPwd} />
            {/* Barra de fortaleza */}
            {pwdStrength && (
              <div className="profile-pwd-strength">
                <div className="profile-pwd-strength-bar">
                  <div style={{ width: pwdStrength.width, background: pwdStrength.color }} />
                </div>
                <span style={{ color: pwdStrength.color }}>{pwdStrength.label}</span>
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">Confirmar nueva contraseña</label>
            <div className="profile-pwd-input">
              <input
                className="form-input"
                type={showConfirm ? 'text' : 'password'}
                value={confirmPwd}
                onChange={e => setConfirmPwd(e.target.value)}
                placeholder="Repite la nueva contraseña"
                required
              />
              <button type="button" className="profile-eye-btn" onClick={() => setShowConfirm(v => !v)}>
                {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {confirmPwd && newPwd && confirmPwd !== newPwd && (
              <div className="error-text">Las contraseñas no coinciden</div>
            )}
          </div>

          </div>

          {pwdError && <div className="error-text">{pwdError}</div>}
          {pwdSuccess && (
            <div className="profile-success">
              <CheckCircle size={15} /> Contraseña actualizada correctamente
            </div>
          )}

          <div className="profile-footer">
            <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={pwdLoading}>Cambiar contraseña</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
