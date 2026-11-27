import Sidebar from './Sidebar';
import { NotificationsProvider } from '../../context/NotificationsContext';
import './Layout.css';

export default function Layout({ children }) {
  return (
    <NotificationsProvider>
      <Sidebar />
      <div className="page-wrapper">
        <main className="page-content">
          {children}
        </main>
      </div>
    </NotificationsProvider>
  );
}
