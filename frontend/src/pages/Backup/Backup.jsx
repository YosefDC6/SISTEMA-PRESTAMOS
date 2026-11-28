import { useState, useEffect, useCallback } from 'react';
import {
  Database,
  Download,
  AlertCircle,
  CheckCircle2,
  HardDrive,
  Server,
  Clock,
  Layers,
  KeyRound
} from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { backupAPI } from '../../api/backup';
import Button from '../../components/ui/Button';
import './Backup.css';

import SectionHelp from '../../components/ui/SectionHelp';
export default function Backup() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  // Clave con la que se cifra la copia
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyForm, setKeyForm] = useState({ password: '', confirm: '' });
  const [keyError, setKeyError] = useState('');

  const loadInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await backupAPI.getDbInfo();
      setInfo(data);
    } catch (err) {
      console.error(err);
      setError(err?.error || 'No se pudo cargar la información de la base de datos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInfo();
  }, [loadInfo]);

  const openKey = () => { setKeyForm({ password: '', confirm: '' }); setKeyError(''); setKeyOpen(true); };

  const handleDownload = async (e) => {
    e?.preventDefault();
    if (keyForm.password.length < 8) { setKeyError('La clave debe tener al menos 8 caracteres.'); return; }
    if (keyForm.password !== keyForm.confirm) { setKeyError('Las dos claves no coinciden.'); return; }
    setDownloading(true);
    setError('');
    setKeyError('');
    setSuccess(false);
    try {
      const blob = await backupAPI.getBackup(keyForm.password, keyForm.confirm);
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      const date = new Date().toISOString().slice(0, 10);
      link.setAttribute('download', `respaldo-inventario-${date}.sql.cifrado`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
      setKeyOpen(false);
      setKeyForm({ password: '', confirm: '' });
      setSuccess(true);
      await loadInfo();
    } catch (err) {
      if (err?.cancelled) setKeyError(err.error);
      else setKeyError(err?.error || 'Error al generar o descargar la copia de seguridad.');
    } finally {
      setDownloading(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Nunca';
    const date = new Date(dateStr);
    return date.toLocaleString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  };

  return (
    <div className="backup-page animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Copia de Seguridad</h1>
          <p className="page-subtitle">Gestiona y descarga respaldos de la base de datos</p>
        </div>
      </div>
      <SectionHelp section="/backup" />

      {loading ? (
        <div className="flex-center" style={{ padding: 80 }}>
          <span className="spinner spinner-lg" />
        </div>
      ) : error && !info ? (
        <div className="backup-error-container">
          <AlertCircle size={40} className="backup-error-icon" />
          <p>{error}</p>
          <Button onClick={loadInfo} style={{ marginTop: 16 }}>Reintentar</Button>
        </div>
      ) : (
        <div className="backup-grid">
          <div className="backup-card main-card">
            <div className="database-visual-wrapper">
              <div className={`database-pulse-circle ${downloading ? 'pulse-active' : ''}`}>
                <Database className="db-main-icon" />
              </div>
            </div>

            <h2 className="backup-section-title">Respaldar Servidor</h2>
            <p className="backup-description">
              Genera un archivo con todo lo necesario para reconstruir la base de datos (estructura y registros).
              Como trae los datos de los alumnos y las contraseñas cifradas de todas las cuentas, el archivo sale
              <strong> protegido con una clave</strong> que tú eliges: sin ella no se puede abrir.
            </p>
            <p className="backup-description" style={{ marginTop: -6 }}>
              Para restaurarlo: <code>npm run descifrar-respaldo -- archivo.sql.cifrado</code> (pide la clave y deja
              el .sql). Las fotos (carpeta <code>backend/uploads/</code>) no van dentro: respáldala también.
            </p>

            <div className="db-info-list">
              <div className="db-info-item">
                <Server size={18} className="info-icon" />
                <div className="info-text">
                  <span className="info-label">Host de Base de Datos</span>
                  <span className="info-value">{info?.host}</span>
                </div>
              </div>

              <div className="db-info-item">
                <HardDrive size={18} className="info-icon" />
                <div className="info-text">
                  <span className="info-label">Nombre Base de Datos</span>
                  <span className="info-value">{info?.database}</span>
                </div>
              </div>

              <div className="db-info-item">
                <Clock size={18} className="info-icon" />
                <div className="info-text">
                  <span className="info-label">Último Respaldo Exitoso</span>
                  <span className="info-value">{formatDate(info?.lastBackup)}</span>
                </div>
              </div>
            </div>

            <div className="backup-actions">
              <Button
                data-guide="backup-btn"
                onClick={openKey}
                loading={downloading}
                icon={<Download size={18} style={{ marginRight: 8 }} />}
                className="btn-backup-download"
              >
                {downloading ? 'Generando copia...' : 'Generar y descargar copia cifrada'}
              </Button>
            </div>

            {success && (
              <div className="backup-success-alert">
                <CheckCircle2 size={18} className="success-icon" />
                <span>Copia descargada. Guarda la clave en un lugar seguro: sin ella no se puede restaurar.</span>
              </div>
            )}

            {error && (
              <div className="backup-error-alert">
                <AlertCircle size={18} className="error-icon" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="backup-card stats-card">
            <div className="stats-header">
              <Layers size={20} className="stats-header-icon" />
              <div>
                <h3 className="stats-card-title">Resumen de Tablas</h3>
                <p className="stats-card-subtitle">{info?.tableCount} tablas · {info?.totalRows?.toLocaleString()} registros totales</p>
              </div>
            </div>

            <div className="table-stats-list">
              <div className="table-stats-header">
                <span>Tabla</span>
                <span>Registros</span>
              </div>
              {info?.stats?.map(({ table, count }) => (
                <div key={table} className="table-stats-row">
                  <span className="table-name-code"><code>{table}</code></span>
                  <span className="table-row-count">{count.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      <Modal open={keyOpen} onClose={() => !downloading && setKeyOpen(false)} title="Clave para proteger la copia" size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => setKeyOpen(false)} disabled={downloading}>Cancelar</Button>
          <Button type="submit" form="backup-key-form" loading={downloading} icon={<Download size={16} />}>Descargar</Button>
        </>}>
        <form id="backup-key-form" onSubmit={handleDownload}>
          <div className="backup-key-intro">
            <KeyRound size={20} />
            <p>Esta clave se necesita para restaurar la copia. <strong>No se guarda en el sistema</strong>: si la olvidas, la copia no sirve. Anótala en un lugar seguro.</p>
          </div>
          <div className="form-group">
            <label className="form-label">Clave (mínimo 8 caracteres)</label>
            <input className="form-input" type="password" autoFocus autoComplete="new-password"
              value={keyForm.password} onChange={(e) => setKeyForm((f) => ({ ...f, password: e.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Escríbela otra vez</label>
            <input className="form-input" type="password" autoComplete="new-password"
              value={keyForm.confirm} onChange={(e) => setKeyForm((f) => ({ ...f, confirm: e.target.value }))} />
          </div>
          {keyError && <div className="error-text">{keyError}</div>}
          <p className="form-hint">Te pediremos también tu contraseña de usuario para confirmar que eres tú.</p>
        </form>
      </Modal>
    </div>
  );
}
