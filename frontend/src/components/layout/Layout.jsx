import Sidebar from './Sidebar';
import { NotificationsProvider } from '../../context/NotificationsContext';
import { GuideProvider } from '../guide/GuideContext';
import './Layout.css';

export default function Layout({ children }) {
  return (
    <NotificationsProvider>
      {/* Guía de Ponchito: panel de secciones y recorridos guiados */}
      <GuideProvider>
        <Sidebar />
        <div className="page-wrapper">
          <main className="page-content">
            {children}
          </main>
        </div>
      </GuideProvider>
    </NotificationsProvider>
  );
}
