// Menú del alumno: se abre al dar clic en su nombre / icono del encabezado.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { User, KeyRound, MonitorSmartphone, LogOut, ChevronDown } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import StudentProfileModal, { initials } from './StudentProfileModal';
import './StudentProfile.css';

export default function StudentUserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const [modalTab, setModalTab] = useState(null); // null = cerrado
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  const toggle = () => {
    const b = btnRef.current?.getBoundingClientRect();
    if (b) setPos({ top: b.bottom + 8, right: Math.max(8, window.innerWidth - b.right) });
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const openTab = (t) => { setOpen(false); setModalTab(t); };
  const handleLogout = () => { setOpen(false); logout(); navigate('/student/login'); };

  return (
    <>
      <button ref={btnRef} type="button" className={`student-user-info su-trigger${open ? ' open' : ''}`}
        onClick={toggle} aria-haspopup="menu" aria-expanded={open} title="Mi cuenta">
        <div className="student-user-avatar">{initials(user?.full_name)}</div>
        <div className="student-user-text">
          <span className="student-user-name">{user?.full_name}</span>
          <span className="student-user-control">{user?.control_number}</span>
        </div>
        <ChevronDown size={14} className="su-chevron" />
      </button>

      {open && createPortal(
        <div ref={menuRef} className="su-menu" role="menu" style={pos}>
          <div className="su-menu-head">
            <div className="student-user-avatar">{initials(user?.full_name)}</div>
            <div>
              <strong>{user?.full_name}</strong>
              <span>{user?.control_number}</span>
            </div>
          </div>
          <button type="button" role="menuitem" onClick={() => openTab('profile')}><User size={16} /> Mi perfil</button>
          <button type="button" role="menuitem" onClick={() => openTab('password')}><KeyRound size={16} /> Cambiar contraseña</button>
          <button type="button" role="menuitem" onClick={() => openTab('sessions')}><MonitorSmartphone size={16} /> Sesión y dispositivos</button>
          <div className="su-sep" />
          <button type="button" role="menuitem" className="danger" onClick={handleLogout}><LogOut size={16} /> Cerrar sesión</button>
        </div>,
        document.body
      )}

      <StudentProfileModal open={!!modalTab} tab={modalTab} onTab={setModalTab} onClose={() => setModalTab(null)} />
    </>
  );
}
