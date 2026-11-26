import Sidebar from './Sidebar';
import './Layout.css';

export default function Layout({ children }) {
  return (
    <>
      <Sidebar />
      <div className="page-wrapper">
        <main className="page-content">
          {children}
        </main>
      </div>
    </>
  );
}
