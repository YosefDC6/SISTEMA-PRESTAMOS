import { useState, useEffect, useCallback } from 'react';
import {
  Database,
  Download,
  AlertCircle,
  CheckCircle2,
  HardDrive,
  Server,
  Clock,
  Layers
} from 'lucide-react';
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

  const handleDownload = async () => {
    setDownloading(true);
    setError('');
    setSuccess(false);
    try {
      const blob = await backupAPI.getBackup();
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;

      const date = new Date().toISOString().slice(0, 10);
      link.setAttribute('download', `backup-inventario-${date}.sql`);
      document.body.appendChild(link);
      link.click();

      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);

      setSuccess(true);
      await loadInfo();
    } catch (err) {
      console.error(err);
      setError(err?.error || 'Error al generar o descargar el archivo de copia de seguridad.');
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
              Esta función genera un archivo estructurado en formato <strong>.sql</strong> conteniendo
              todas las sentencias necesarias para reconstruir la estructura de la base de datos
              (tablas, índices, claves foráneas y secuencias) y restaurar todos los registros.
            </p>
            <p className="backup-description" style={{ marginTop: -6 }}>
              <strong>Importante:</strong> las fotos de artículos y avatares se guardan en la carpeta
              <code> backend/uploads/</code> y no van dentro del .sql; respáldala también.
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
                onClick={handleDownload}
                loading={downloading}
                icon={<Download size={18} style={{ marginRight: 8 }} />}
                className="btn-backup-download"
              >
                {downloading ? 'Generando .sql...' : 'Generar y Descargar Backup'}
              </Button>
            </div>

            {success && (
              <div className="backup-success-alert">
                <CheckCircle2 size={18} className="success-icon" />
                <span>¡Copia de seguridad generada y descargada con éxito!</span>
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
    </div>
  );
}
