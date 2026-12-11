import ForcePasswordChange from '../student/ForcePasswordChange';
import { NavLink } from 'react-router-dom';
import {
  Home, BookOpen, ShoppingCart, ClipboardList, Network,
} from 'lucide-react';
import StudentDueBanner from '../StudentDueBanner';
import ThemeToggle from '../ThemeToggle';
import NotificationBell from './NotificationBell';
import StudentUserMenu from '../student/StudentUserMenu';
import { NotificationsProvider } from '../../context/NotificationsContext';
import { studentNotificationsAPI } from '../../api/students';
import './StudentLayout.css';
import { useStudentCart, cartCount } from '../../utils/studentCart';

const navItems = [
  { to: '/student/dashboard', icon: Home, label: 'Inicio' },
  { to: '/student/catalog', icon: BookOpen, label: 'Catálogo' },
  { to: '/student/orders/new', icon: ShoppingCart, label: 'Nuevo pedido' },
  { to: '/student/orders', icon: ClipboardList, label: 'Mis Pedidos' },
];

export default function StudentLayout({ children }) {
  const [cart] = useStudentCart();
  const inCart = cartCount(cart);
  return (
    // Avisos del alumno: su pedido fue aprobado o rechazado
    <NotificationsProvider api={studentNotificationsAPI} withBadges={false}>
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
                {to === '/student/orders/new' && inCart > 0 && <span className="student-nav-cart" aria-label={`${inCart} en el carrito`}>{inCart}</span>}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="student-header-right">
          <NotificationBell variant="student" />
          <ThemeToggle className="student-theme" />
          <StudentUserMenu />
        </div>
      </header>

      {/* Main content */}
      <ForcePasswordChange />
      <main className="student-main">
        <StudentDueBanner />
        {children}
      </main>
    </div>
    </NotificationsProvider>
  );
}
