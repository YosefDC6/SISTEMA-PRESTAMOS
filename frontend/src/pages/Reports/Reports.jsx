import ReportsPanel from '../../components/ReportsPanel';
import SectionHelp from '../../components/ui/SectionHelp';

export default function Reports() {
  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 16 }}>
        <h1 className="page-title">Reportes</h1>
        <p className="page-subtitle">Descarga la información del laboratorio para revisarla en Excel o para tus reportes</p>
      </div>
      <SectionHelp section="/reports" />
      <ReportsPanel />
    </div>
  );
}
