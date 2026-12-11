import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Download, AlertCircle, CheckCircle2, AlertTriangle, KeyRound, FolderClock, RefreshCw,
  Lock, LockOpen, Copy, Check, ChevronDown, Database, Images,
} from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { backupAPI } from '../../api/backup';
import Button from '../../components/ui/Button';
import SectionHelp from '../../components/ui/SectionHelp';
import './Backup.css';

// ── Formatos ──────────────────────────────────────────────────────────────
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
const time = (d) => d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });

/** «hoy, 12:13 a.m.», «ayer, 2:00 a.m.», «lun 7 de dic, 2:00 a.m.» */
function whenText(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  const n = daysBetween(d, new Date());
  if (n === 0) return `hoy, ${time(d)}`;
  if (n === 1) return `ayer, ${time(d)}`;
  return `${d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(d)}`;
}
const ageText = (iso) => {
  const n = daysBetween(new Date(iso), new Date());
  return n === 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`;
};

// Nombres de las tablas en palabras de todos los días (las demás se muestran tal cual)
const TABLE_NAMES = {
  users: 'Personal', students: 'Alumnos', categories: 'Categorías', items: 'Artículos',
  lab_assets: 'Equipos con etiqueta', orders: 'Pedidos', order_items: 'Material de los pedidos',
  loans: 'Préstamos', loan_items: 'Material prestado', returns: 'Devoluciones', return_items: 'Material devuelto',
  inventory_counts: 'Conteos', inventory_count_lines: 'Artículos contados', loan_email_notices: 'Avisos de vencimiento',
  reservations: 'Reservas', reservation_items: 'Material reservado', maintenance_tickets: 'Mantenimiento',
  student_tokens: 'Enlaces de correo', mail_log: 'Correos enviados', form_materials: 'Materiales del formato',
  staff_devices: 'Equipos del personal', student_sessions: 'Sesiones de alumnos', staff_sessions: 'Sesiones del personal',
  student_notifications: 'Avisos a alumnos', notifications: 'Avisos del personal', notif_cursor: 'Avisos leídos',
  notif_low_stock: 'Avisos de poco material', security_events: 'Eventos de seguridad', audit_log: 'Historial de cambios',
};

/** ¿Cómo estamos? Lo primero que se ve en la pantalla. */
function backupHealth(auto, lastBackup) {
  const lastAuto = auto?.files?.[0]?.created_at || null;
  const last = [lastAuto, lastBackup].filter(Boolean).sort().pop() || null;
  const days = last ? daysBetween(new Date(last), new Date()) : null;
  if (auto?.lastError) {
    return { tone: 'bad', icon: AlertCircle, title: 'La última copia automática falló', last,
      text: auto.lastError.error || 'Revisa la carpeta y el espacio en disco.' };
  }
  if (!last) {
    return { tone: 'bad', icon: AlertTriangle, title: 'Todavía no hay ninguna copia', last,
      text: 'Haz una ahora: si la computadora falla, sin copia se pierde todo.' };
  }
  if (days >= 3) {
    return { tone: 'warn', icon: AlertTriangle, title: `Hace ${days} días que no hay copia`, last,
      text: auto?.enabled ? '¿Estuvo apagado el servidor? Haz una copia ahora.' : 'Las copias automáticas están apagadas: haz una a mano.' };
  }
  return { tone: 'ok', icon: CheckCircle2, title: 'Los datos están respaldados', last, text: null };
}

/** Cuándo toca la siguiente copia automática */
function nextRun(auto) {
  if (!auto?.enabled) return 'apagadas (AUTO_BACKUP=off)';
  const hh = `${String(auto.hour).padStart(2, '0')}:00`;
  const last = auto.files?.[0]?.created_at;
  const doneToday = last && daysBetween(new Date(last), new Date()) === 0;
  if (doneToday) return `mañana a las ${hh}`;
  return new Date().getHours() >= auto.hour ? 'en unos minutos' : `hoy a las ${hh}`;
}

export default function Backup() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadInfo = useCallback(async () => {
    setLoading(true); setError('');
    try { setInfo(await backupAPI.getDbInfo()); }
    catch (err) { setError(err?.error || 'No se pudo cargar la información de la base de datos.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { loadInfo(); }, [loadInfo]);

  // Copia automática ahora (a la carpeta del servidor)
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoMsg, setAutoMsg] = useState(null);
  const runAuto = async () => {
    setAutoRunning(true); setAutoMsg(null);
    try {
      const r = await backupAPI.runAuto();
      setInfo((i) => ({ ...i, auto: r.auto }));
      setAutoMsg({ ok: true, text: `Copia guardada: ${r.name}` });
    } catch (err) {
      setAutoMsg({ ok: false, text: err?.error || 'No se pudo hacer la copia.' });
    } finally { setAutoRunning(false); }
  };

  // Descarga cifrada con clave
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyForm, setKeyForm] = useState({ password: '', confirm: '' });
  const [keyError, setKeyError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const openKey = () => { setKeyForm({ password: '', confirm: '' }); setKeyError(''); setKeyOpen(true); };

  const handleDownload = async (e) => {
    e?.preventDefault();
    if (keyForm.password.length < 8) { setKeyError('La clave debe tener al menos 8 caracteres.'); return; }
    if (keyForm.password !== keyForm.confirm) { setKeyError('Las dos claves no coinciden.'); return; }
    setDownloading(true); setKeyError(''); setDownloaded(false);
    try {
      const blob = await backupAPI.getBackup(keyForm.password, keyForm.confirm);
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `respaldo-inventario-${new Date().toISOString().slice(0, 10)}.sql.cifrado`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setKeyOpen(false);
      setKeyForm({ password: '', confirm: '' });
      setDownloaded(true);
      loadInfo();
    } catch (err) {
      setKeyError(err?.error || 'No se pudo generar o descargar la copia.');
    } finally { setDownloading(false); }
  };

  return (
    <div className="backup-page animate-fade-in">
      <div style={{ marginBottom: 20 }}>
        <h1 className="page-title">Copia de Seguridad</h1>
        <p className="page-subtitle">Copias de toda la información del sistema, por si algo le pasa a la computadora</p>
      </div>
      <SectionHelp section="/backup" />

      {loading && !info ? (
        <div className="flex-center" style={{ padding: 80 }}><span className="spinner spinner-lg" /></div>
      ) : error && !info ? (
        <div className="bk-load-error">
          <AlertCircle size={36} />
          <p>{error}</p>
          <Button onClick={loadInfo}>Reintentar</Button>
        </div>
      ) : (
        <>
          <StatusBand info={info} running={autoRunning} onRun={runAuto} msg={autoMsg} />
          <div className="bk-grid">
            <ServerCopies auto={info.auto} />
            <DownloadCard info={info} downloading={downloading} downloaded={downloaded} onOpen={openKey} />
          </div>
          <RestoreSteps encrypted={info.auto?.encrypted} />
          <Contents info={info} />
        </>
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

// ── Franja de estado: ¿estamos respaldados? ─────────────────────────────────
function StatusBand({ info, running, onRun, msg }) {
  const auto = info.auto;
  const h = backupHealth(auto, info.lastBackup);
  const Icon = h.icon;

  // Últimos 14 días: ¿hubo copia ese día?
  const days = useMemo(() => {
    const done = new Set((auto?.files || []).map((f) => dayKey(new Date(f.created_at))));
    if (info.lastBackup) done.add(dayKey(new Date(info.lastBackup)));
    return Array.from({ length: 14 }, (_, k) => {
      const d = new Date(); d.setDate(d.getDate() - (13 - k));
      return { d, ok: done.has(dayKey(d)), today: k === 13 };
    });
  }, [auto, info.lastBackup]);
  const okDays = days.filter((x) => x.ok).length;

  return (
    <section className={`bk-status tone-${h.tone}`} aria-live="polite">
      <div className="bk-status-main">
        <span className="bk-status-icon"><Icon size={26} /></span>
        <div className="bk-status-text">
          <h2>{h.title}</h2>
          <p>
            {h.text || <>Última copia <strong>{whenText(h.last)}</strong></>}
            {h.text && h.last ? <> · última: {whenText(h.last)}</> : null}
          </p>
          <p className="bk-status-next">Siguiente copia automática: <strong>{nextRun(auto)}</strong></p>
        </div>
        <Button variant={h.tone === 'ok' ? 'secondary' : 'primary'} onClick={onRun} loading={running}
          icon={<RefreshCw size={16} />} className="bk-status-btn">
          {running ? 'Guardando…' : 'Hacer copia ahora'}
        </Button>
      </div>

      <div className="bk-strip" role="img" aria-label={`Hubo copia en ${okDays} de los últimos 14 días`}>
        <div className="bk-strip-days">
          {days.map(({ d, ok, today }) => (
            <span key={d.toISOString()} className={`bk-day${ok ? ' ok' : ''}${today ? ' today' : ''}`}
              title={`${d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}: ${ok ? 'con copia' : 'sin copia'}`}>
              <i />
              <small>{d.toLocaleDateString('es-MX', { weekday: 'narrow' })}</small>
            </span>
          ))}
        </div>
        <span className="bk-strip-caption">{okDays} de los últimos 14 días con copia</span>
      </div>

      {msg && (
        <p className={`bk-msg ${msg.ok ? 'ok' : 'bad'}`}>
          {msg.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />} {msg.text}
        </p>
      )}
    </section>
  );
}

// ── Copias guardadas en el servidor ─────────────────────────────────────────
function ServerCopies({ auto }) {
  const [copied, setCopied] = useState(false);
  const [all, setAll] = useState(false);
  if (!auto) return null;
  const files = auto.files || [];
  const shown = all ? files : files.slice(0, 5);
  const copyPath = async () => {
    try { await navigator.clipboard.writeText(auto.dir); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* sin portapapeles */ }
  };

  return (
    <section className="bk-card">
      <header className="bk-card-head">
        <FolderClock size={20} />
        <div>
          <h3>Copias en el servidor</h3>
          <p>{auto.enabled
            ? <>Una al día a partir de las {String(auto.hour).padStart(2, '0')}:00 (o al encender, si ese día no se hizo). Se guardan las últimas {auto.keep}, con las fotos nuevas.</>
            : <>Las copias automáticas están apagadas (<code>AUTO_BACKUP=off</code>). El botón de arriba sí guarda una aquí.</>}</p>
        </div>
      </header>

      <div className="bk-path">
        <span className="bk-label">Carpeta</span>
        <div className="bk-path-row">
          <code title={auto.dir}>{'\u200E'}{auto.dir}{'\u200E'}</code>
          <button type="button" className="bk-icon-btn" onClick={copyPath} aria-label="Copiar la ruta de la carpeta">
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
      </div>

      <dl className="bk-facts">
        <div><dt>Guardadas</dt><dd>{auto.count} de {auto.keep}</dd></div>
        <div><dt>Espacio</dt><dd>{fmtSize(auto.totalSize || 0)}</dd></div>
        <div className={auto.encrypted ? '' : 'attn'}>
          <dt>Protección</dt>
          <dd>{auto.encrypted ? <><Lock size={14} /> Con clave</> : <><LockOpen size={14} /> Sin clave</>}</dd>
        </div>
      </dl>
      {!auto.encrypted && (
        <p className="bk-note">Quien abra esa carpeta puede leer los datos. Para protegerlas, pon <code>BACKUP_PASSWORD</code> en el <code>.env</code> del servidor.</p>
      )}

      {files.length > 0 ? (
        <ul className="bk-files">
          {shown.map((f, i) => (
            <li key={f.name}>
              <span className={`bk-file-dot${i === 0 ? ' newest' : ''}`} />
              <span className="bk-file-when">{whenText(f.created_at)}</span>
              <code className="bk-file-name" title={f.name}>{f.name}</code>
              <span className="bk-file-size">{fmtSize(f.size)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="bk-empty">Todavía no hay copias en esta carpeta.</p>
      )}
      {files.length > 5 && (
        <button type="button" className="bk-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver las ${files.length}`}
        </button>
      )}
      <p className="bk-tip">Si puedes, apunta <code>BACKUP_DIR</code> a otro disco o una USB: si falla el disco del servidor, las copias se salvan.</p>
    </section>
  );
}

// ── Descargar una copia cifrada ──────────────────────────────────────────────
function DownloadCard({ info, downloading, downloaded, onOpen }) {
  return (
    <section className="bk-card bk-download">
      <header className="bk-card-head">
        <Download size={20} />
        <div>
          <h3>Llevarte una copia</h3>
          <p>Descarga todo a esta computadora para guardarlo en una USB o en la nube.</p>
        </div>
      </header>

      <div className="bk-lock-note">
        <KeyRound size={18} />
        <p>Trae datos de los alumnos, así que sale <strong>protegida con una clave</strong> que eliges al descargar. Sin la clave no se puede abrir.</p>
      </div>

      <Button data-guide="backup-btn" onClick={onOpen} loading={downloading} icon={<Download size={18} />} className="bk-download-btn">
        {downloading ? 'Generando copia…' : 'Descargar copia con clave'}
      </Button>

      {downloaded && (
        <p className="bk-msg ok"><CheckCircle2 size={16} /> Copia descargada. Guarda la clave en un lugar seguro.</p>
      )}

      <dl className="bk-facts bk-facts-small">
        <div><dt>Base de datos</dt><dd><code>{info.database}</code> en {info.host}</dd></div>
        <div><dt>Última copia</dt><dd>{whenText(info.lastBackup) || 'ninguna'}</dd></div>
      </dl>
      <p className="bk-tip"><Images size={14} /> Las fotos no van en el archivo: copia también la carpeta <code>backend/uploads/</code>.</p>
    </section>
  );
}

// ── Cómo restaurar ──────────────────────────────────────────────────────────
function RestoreSteps({ encrypted }) {
  return (
    <details className="bk-fold">
      <summary><span>Cómo restaurar una copia</span><ChevronDown size={18} /></summary>
      <ol className="bk-steps">
        <li>
          <strong>Si el archivo termina en <code>.cifrado</code></strong>, quítale la clave en la carpeta <code>backend</code>:
          <pre>npm run descifrar-respaldo -- archivo.sql.cifrado</pre>
          Pide la clave y deja junto un archivo <code>.sql</code>.
          {encrypted ? ' Las copias automáticas de este servidor también vienen cifradas.' : ''}
        </li>
        <li>
          <strong>Carga el <code>.sql</code> en PostgreSQL</strong> (mejor en una base vacía):
          <pre>psql -U postgres -d lab_inventory -f archivo.sql</pre>
        </li>
        <li><strong>Copia las fotos</strong> de vuelta a <code>backend/uploads/</code> y arranca el sistema.</li>
      </ol>
    </details>
  );
}

// ── Qué contiene ────────────────────────────────────────────────────────────
function Contents({ info }) {
  const rows = [...(info.stats || [])].sort((a, b) => b.count - a.count);
  return (
    <details className="bk-fold">
      <summary>
        <span>Qué contiene la copia</span>
        <span className="bk-fold-meta"><Database size={14} /> {info.tableCount} tablas · {info.totalRows?.toLocaleString('es-MX')} registros</span>
        <ChevronDown size={18} />
      </summary>
      <ul className="bk-tables">
        {rows.map(({ table, count }) => (
          <li key={table} className={count ? '' : 'empty'}>
            <span className="bk-table-name">{TABLE_NAMES[table] || table}</span>
            <span className="bk-table-count">{count.toLocaleString('es-MX')}</span>
            {TABLE_NAMES[table] && <code className="bk-table-raw">{table}</code>}
          </li>
        ))}
      </ul>
    </details>
  );
}
