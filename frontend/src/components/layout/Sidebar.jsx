import { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard, Package, ArrowLeftRight, RotateCcw,
  Users, History, Tag, LogOut, Network, UserCog, ClipboardList,
  ChevronDown, Database, Warehouse, ScanLine, QrCode
} from 'lucide-react';
import ProfileModal from '../ui/ProfileModal';
import ThemeToggle from '../ThemeToggle';
import NotificationBell from './NotificationBell';
import { useNotifications } from '../../context/NotificationsContext';
import './Sidebar.css';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/inventory', icon: Package, label: 'Inventario préstamos' },
  { to: '/lab-inventory', icon: Warehouse, label: 'Inventario general' },
  { to: '/loans', icon: ArrowLeftRight, label: 'Préstamos' },
  { to: '/paper', icon: ScanLine, label: 'Solicitudes en papel' },
  { to: '/returns', icon: RotateCcw, label: 'Devoluciones' },
  { to: '/orders', icon: ClipboardList, label: 'Pedidos' },
  { to: '/users', icon: Users, label: 'Usuarios', adminOnly: true },
  { to: '/categories', icon: Tag, label: 'Categorías', adminOnly: true },
  { to: '/history', icon: History, label: 'Historial', adminOnly: true },
  { to: '/qr', icon: QrCode, label: 'QR para salones', adminOnly: true },
  { to: '/backup', icon: Database, label: 'Copia de Seguridad', adminOnly: true },
];

export default function Sidebar() {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { isNew } = useNotifications();

  // Cerrar el menú móvil al cambiar de ruta
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = () => { logout(); navigate('/login'); };

  const initials = user?.full_name?.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';

  const visibleNav = navItems.filter(({ adminOnly }) => !adminOnly || isAdmin);

  return (
    <>
      <aside className="sidebar">
        {/* ── Header / Logo ── */}
        <div
          className="sidebar-header"
          onClick={() => setMenuOpen(prev => !prev)}
          role="button"
          aria-expanded={menuOpen}
          aria-label="Abrir menú de navegación"
        >
          <div className="sidebar-logo">
            <Network size={22} className="sidebar-logo-icon" />
            <div>
              <span className="sidebar-logo-text">Laboratorio de Redes</span>
              <span className="sidebar-logo-sub">Inventario</span>
            </div>
            {/* Chevron: solo visible en móvil (CSS lo oculta en desktop) */}
            <ChevronDown
              size={16}
              className={`sidebar-logo-chevron${menuOpen ? ' open' : ''}`}
            />
          </div>
          <div className="sidebar-network-bg" aria-hidden="true">
            <svg width="100%" height="60" viewBox="0 0 240 60" fill="none">
              <circle cx="20" cy="30" r="3" fill="rgba(254, 219, 155, 0.3)" />
              <circle cx="80" cy="15" r="3" fill="rgba(254, 247, 155, 0.3)" />
              <circle cx="140" cy="40" r="3" fill="rgba(254, 231, 155, 0.3)" />
              <circle cx="200" cy="20" r="3" fill="rgba(254, 211, 155, 0.3)" />
              <circle cx="230" cy="45" r="3" fill="rgba(254, 231, 155, 0.3)" />
              <line x1="20" y1="30" x2="80" y2="15" stroke="rgba(254, 211, 155, 0.15)" strokeWidth="1" />
              <line x1="80" y1="15" x2="140" y2="40" stroke="rgba(254, 211, 155, 0.15)" strokeWidth="1" />
              <line x1="140" y1="40" x2="200" y2="20" stroke="rgba(254, 214, 155, 0.15)" strokeWidth="1" />
              <line x1="200" y1="20" x2="230" y2="45" stroke="rgba(254, 228, 155, 0.15)" strokeWidth="1" />
            </svg>
          </div>
        </div>

        {/* ── Nav (solo desktop, en móvil se muestra en el dropdown) ── */}
        <nav className="sidebar-nav">
          {visibleNav.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
            >
              <Icon size={18} className="sidebar-link-icon" />
              <span>{label}</span>
              {isNew(to) && <span className="nav-dot" title="Hay algo nuevo" />}
            </NavLink>
          ))}
        </nav>

        {/* ── Footer (solo desktop) ── */}
        <div className="sidebar-footer">
          <button
            className="sidebar-user sidebar-user-btn"
            onClick={(e) => { e.stopPropagation(); setProfileOpen(true); }}
            title="Editar mi perfil"
          >
            <div className="sidebar-user-avatar">
              {user?.avatar_url
                ? <img src={user.avatar_url} alt={user.full_name} className="sidebar-avatar-img" />
                : initials
              }
              <div className="sidebar-avatar-edit-icon">
                <UserCog size={10} />
              </div>
            </div>
            <div className="sidebar-user-info">
              <span className="sidebar-user-name">{user?.username}</span>
              <span className="sidebar-user-role">{user?.role === 'admin' ? 'Administrador' : 'Auxiliar'}</span>
            </div>
          </button>
          <NotificationBell />
          <ThemeToggle className="sidebar-theme" />
          <button className="sidebar-logout" onClick={handleLogout} title="Cerrar sesión">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* ── Dropdown menú móvil ── */}
      <div className={`sidebar-mobile-menu${menuOpen ? ' open' : ''}`} role="navigation">
        {visibleNav.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            <Icon size={18} className="sidebar-link-icon" />
            <span>{label}</span>
            {isNew(to) && <span className="nav-dot" title="Hay algo nuevo" />}
          </NavLink>
        ))}

        {/* Footer en el dropdown: info usuario + logout */}
        <div className="sidebar-mobile-footer">
          <button
            className="sidebar-user sidebar-user-btn"
            onClick={() => { setMenuOpen(false); setProfileOpen(true); }}
            title="Editar mi perfil"
          >
            <div className="sidebar-user-avatar">
              {user?.avatar_url
                ? <img src={user.avatar_url} alt={user.full_name} className="sidebar-avatar-img" />
                : initials
              }
              <div className="sidebar-avatar-edit-icon">
                <UserCog size={10} />
              </div>
            </div>
            <div className="sidebar-user-info">
              <span className="sidebar-user-name">{user?.full_name}</span>
              <span className="sidebar-user-role">{user?.role === 'admin' ? 'Administrador' : 'Auxiliar'}</span>
            </div>
          </button>
          <ThemeToggle className="sidebar-theme" showLabel />
          <button className="sidebar-mobile-logout" onClick={handleLogout}>
            <LogOut size={15} />
            Cerrar sesión
          </button>
        </div>
      </div>

      {/* Overlay para cerrar el menú al tocar fuera */}
      {menuOpen && (
        <div
          className="sidebar-mobile-overlay"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
}

