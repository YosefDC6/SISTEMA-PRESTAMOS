import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  Home, BookOpen, ShoppingCart, ClipboardList,
  LogOut, Network, GraduationCap
} from 'lucide-react';
import StudentDueBanner from '../StudentDueBanner';
import ThemeToggle from '../ThemeToggle';
import './StudentLayout.css';

const navItems = [
  { to: '/student/dashboard', icon: Home, label: 'Inicio' },
  { to: '/student/catalog', icon: BookOpen, label: 'Catálogo' },
  { to: '/student/orders/new', icon: ShoppingCart, label: 'Nuevo Pedido' },
  { to: '/student/orders', icon: ClipboardList, label: 'Mis Pedidos' },
];

export default function StudentLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => { logout(); navigate('/student/login'); };

  return (
    <div className="student-layout">
      {/* Header */}
      <header className="student-header">
        <div className="student-header-left">
          <div className="student-header-logo">
            <Network size={20} className="student-header-logo-icon" />
            <span className="student-header-logo-text">Lab Redes</span>
          </div>
          <nav className="student-nav">
            {navItems.map(({ to, icon: Icon, label }) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) => `student-nav-link${isActive ? ' active' : ''}`}
              >
                <Icon size={16} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="student-header-right">
          <div className="student-user-info">
            <div className="student-user-avatar">
              <GraduationCap size={16} />
            </div>
            <div className="student-user-text">
              <span className="student-user-name">{user?.full_name}</span>
              <span className="student-user-control">{user?.control_number}</span>
            </div>
          </div>
          <ThemeToggle className="student-theme" />
          <button className="student-logout-btn" onClick={handleLogout} title="Cerrar sesión">
            <LogOut size={16} />
            <span>Salir</span>
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="student-main">
        <StudentDueBanner />
        {children}
      </main>
    </div>
  );
}
