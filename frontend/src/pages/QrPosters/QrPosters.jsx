// Códigos QR: carteles para los salones (portal de estudiantes, /student/qr?salon=A)
// y una tarjeta para el personal (servicio social y encargados, /login). El QR
// solo lleva la dirección: no contiene ningún dato secreto ni da acceso sin
// iniciar sesión, y el panel además solo abre en equipos autorizados.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, Network, Wifi, ScanLine, LogIn, ShieldCheck, AlertTriangle, Smartphone, Copy, Share2, Users, GraduationCap } from 'lucide-react';
import Button from '../../components/ui/Button';
import { devicesAPI } from '../../api/devices';
import { makeQR, qrToSvgPath } from '../../utils/qrcode';
import './QrPosters.css';

import SectionHelp from '../../components/ui/SectionHelp';
const SALONES = [
  { value: 'A', label: 'Aula A' },
  { value: 'B', label: 'Aula B' },
  { value: 'C', label: 'Aula C' },
  { value: '', label: 'General (sin salón)' },
];

// host puede ser un nombre/IP de la red local o la dirección pública completa (https://...)
const baseUrl = (host, port) => {
  if (/^https?:\/\//.test(host)) return host.replace(/\/$/, '');
  const p = Number(port) === 80 || !port ? '' : `:${port}`;
  return `http://${host}${p}`;
};
const buildUrl = (host, port, salon) => `${baseUrl(host, port)}/student/qr${salon ? `?salon=${salon}` : ''}`;
const staffUrl = (host, port) => `${baseUrl(host, port)}/login`;

// Dirección configurada, si no el nombre .local y, de respaldo, la IP.
const defaultHost = (d) => d.public_url || d.mdns || d.ips[0] || window.location.hostname;

function QrSvg({ text, className }) {
  const { d, viewBox } = useMemo(() => qrToSvgPath(makeQR(text, 'M')), [text]);
  return (
    <svg className={className} viewBox={viewBox} shapeRendering="crispEdges" role="img" aria-label={`Código QR: ${text}`}>
      <rect width="100%" height="100%" fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

function Poster({ url, salon, wifi }) {
  const label = SALONES.find((s) => s.value === salon)?.label;
  return (
    <div className="qr-poster">
      <div className="qr-poster-head">
        <span className="qr-poster-logo"><Network size={30} /></span>
        <div>
          <strong>Laboratorio de Redes</strong>
          <span>Préstamo de material</span>
        </div>
      </div>
      <h2 className="qr-poster-title">Pide material desde tu celular</h2>
      {salon && <div className="qr-poster-salon">{label}</div>}
      <QrSvg text={url} className="qr-poster-code" />
      <ol className="qr-poster-steps">
        <li><Wifi size={18} />
          <span>Conéctate a la red del laboratorio{wifi && <b className="qr-poster-wifi">{wifi}</b>}</span>
        </li>
        <li><ScanLine size={18} /><span>Escanea el código con la cámara</span></li>
        <li><LogIn size={18} /><span>Entra con tu número de control y haz tu pedido</span></li>
      </ol>
      <p className="qr-poster-url">{url}</p>
      <p className="qr-poster-note">
        <ShieldCheck size={14} /> El código debe abrir exactamente esta dirección. Si te lleva a otra página o te pide
        datos fuera del sistema, no escribas nada y avisa al personal.
      </p>
    </div>
  );
}

// Tarjeta para el personal: entrar al panel desde su celular
function StaffCard({ url, wifi }) {
  return (
    <div className="qr-poster qr-poster--staff">
      <div className="qr-poster-head">
        <span className="qr-poster-logo"><Network size={30} /></span>
        <div>
          <strong>Laboratorio de Redes</strong>
          <span>Panel del personal</span>
        </div>
      </div>
      <h2 className="qr-poster-title">Entra al panel desde tu celular</h2>
      <div className="qr-poster-salon">Servicio social y encargados</div>
      <QrSvg text={url} className="qr-poster-code" />
      <ol className="qr-poster-steps">
        <li><Wifi size={18} />
          <span>Conéctate a la red del laboratorio{wifi && <b className="qr-poster-wifi">{wifi}</b>}</span>
        </li>
        <li><ScanLine size={18} /><span>Escanea el código con la cámara</span></li>
        <li><LogIn size={18} /><span>Entra con el usuario y la contraseña que te dio un administrador</span></li>
        <li><Smartphone size={18} /><span>La primera vez, pide a un administrador que apruebe tu celular</span></li>
      </ol>
      <p className="qr-poster-url">{url}</p>
      <p className="qr-poster-note">
        <ShieldCheck size={14} /> Solo para el personal: no lo pegues en los salones. Sin una cuenta y un celular
        aprobado, el panel no abre.
      </p>
    </div>
  );
}

export default function QrPosters() {
  const [mode, setMode] = useState('students'); // 'students' | 'staff'
  const [copied, setCopied] = useState(false);
  const [info, setInfo] = useState(null);
  const [host, setHost] = useState('');
  const [selected, setSelected] = useState(['A', 'B', 'C']);
  const [preview, setPreview] = useState('A');
  const [wifi, setWifi] = useState(() => { try { return localStorage.getItem('lab.qr.wifi') || ''; } catch { return ''; } });
  const [error, setError] = useState('');

  useEffect(() => {
    devicesAPI.addresses()
      .then((d) => { setInfo(d); setHost(defaultHost(d)); })
      .catch((e) => { setError(e?.error || 'No se pudieron leer las direcciones del servidor.'); setHost(window.location.hostname); });
  }, []);
  useEffect(() => { try { localStorage.setItem('lab.qr.wifi', wifi); } catch { /* nada */ } }, [wifi]);

  const port = info?.port || window.location.port || 80;
  const hosts = useMemo(() => {
    const list = [];
    if (info?.public_url) list.push({ value: info.public_url, label: `${info.public_url} (dirección configurada)` });
    (info?.ips || []).forEach((ip) => list.push({ value: ip, label: `${ip} (IP del servidor: úsala si el nombre no abre)` }));
    if (info?.mdns) list.push({ value: info.mdns, label: `${info.mdns} (recomendada: no cambia aunque cambie la IP)` });
    if (host && !list.some((h) => h.value === host)) list.push({ value: host, label: host });
    return list;
  }, [info, host]);

  const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(host);
  const toggle = (v) => setSelected((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]));
  const ordered = SALONES.map((s) => s.value).filter((v) => selected.includes(v));

  const downloadPng = (salon, staff = false) => {
    const url = staff ? staffUrl(host, port) : buildUrl(host, port, salon);
    const qr = makeQR(url, 'M');
    const scale = 16; const margin = 4; const n = (qr.size + margin * 2) * scale;
    const label = staff ? 'Laboratorio de Redes · Panel del personal' : salon ? `Laboratorio de Redes · Aula ${salon}` : 'Laboratorio de Redes';
    const canvas = document.createElement('canvas');
    canvas.width = n; canvas.height = n + 90;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    qr.modules.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
    }));
    ctx.textAlign = 'center';
    ctx.font = `bold ${staff ? 30 : 34}px system-ui, sans-serif`;
    ctx.fillText(label, n / 2, n + 30);
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText(url, n / 2, n + 70);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = staff ? 'qr-panel-personal.png' : `qr-${salon ? `aula-${salon.toLowerCase()}` : 'general'}.png`;
    a.click();
  };

  // Para mandarlo por WhatsApp o correo
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(staffUrl(host, port)); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt('Copia el enlace:', staffUrl(host, port)); }
  };
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const share = () => navigator.share({ title: 'Panel del Laboratorio de Redes', text: 'Entra al panel del personal:', url: staffUrl(host, port) }).catch(() => {});
  const staff = mode === 'staff';
  const printCount = staff ? 1 : ordered.length;

  return (
    <div className="animate-fade-in qr-page">
      <div className="flex-between qr-no-print" style={{ marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Códigos QR</h1>
          <p className="page-subtitle">{staff ? 'Tarjeta para que el personal entre al panel desde su celular' : 'Carteles para que los estudiantes entren al portal desde su celular'}</p>
        </div>
        <Button data-guide="qr-print" icon={<Printer size={16} />} onClick={() => window.print()} disabled={!printCount || !host}>
          {staff ? 'Imprimir tarjeta' : `Imprimir ${ordered.length > 1 ? `${ordered.length} carteles` : 'cartel'}`}
        </Button>
      </div>
      <SectionHelp section="/qr" />

      <div className="view-switch qr-mode qr-no-print" role="tablist" aria-label="Para quién es el QR">
        <button type="button" role="tab" aria-selected={!staff} className={!staff ? 'on' : ''} onClick={() => setMode('students')}>
          <GraduationCap size={15} /> Alumnos (salones)
        </button>
        <button type="button" role="tab" aria-selected={staff} className={staff ? 'on' : ''} onClick={() => setMode('staff')}>
          <Users size={15} /> Personal
        </button>
      </div>

      <div className="qr-layout">
        <div className="qr-options qr-no-print">
          <div className="form-group">
            <label className="form-label">Dirección que abrirá el QR</label>
            <select className="form-input" value={host} onChange={(e) => setHost(e.target.value)}>
              {hosts.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
            </select>
            {isLocalhost && (
              <p className="qr-warn"><AlertTriangle size={14} /> «{host}» solo funciona en esta computadora; los celulares no podrán abrirla.</p>
            )}
            {info && !info.ips.length && (
              <p className="qr-warn"><AlertTriangle size={14} /> El servidor está cerrado a la red (HOST=127.0.0.1): los celulares no podrán entrar.</p>
            )}
            {info?.mdns && host === info.mdns && (
              <p className="qr-hint">Antes de imprimir, escanéalo con un celular conectado al Wi-Fi de los alumnos. Si no abre, elige la IP.</p>
            )}
            {info?.ips.includes(host) && (
              <p className="qr-hint">Deja fija esta IP en el servidor: si cambia, hay que volver a imprimir los carteles.</p>
            )}
          </div>

          {!staff && <div className="form-group">
            <label className="form-label">Salones</label>
            <div className="qr-salones">
              {SALONES.map((s) => (
                <label key={s.value || 'general'} className={`qr-salon${selected.includes(s.value) ? ' on' : ''}`}>
                  <input type="checkbox" checked={selected.includes(s.value)} onChange={() => toggle(s.value)} />
                  {s.label}
                </label>
              ))}
            </div>
            <p className="qr-hint">El QR de cada salón deja ese salón ya elegido en el pedido.</p>
          </div>}

          <div className="form-group">
            <label className="form-label">Nombre de la red Wi-Fi (opcional)</label>
            <input className="form-input" value={wifi} maxLength={40} placeholder="p. ej. LAB-REDES"
              onChange={(e) => setWifi(e.target.value)} />
          </div>

          {staff ? (
            <div className="qr-security">
              <strong><ShieldCheck size={16} /> Antes de compartirlo</strong>
              <ul>
                <li>Crea su cuenta en Usuarios (Auxiliar para servicio social).</li>
                <li>Cuando entre por primera vez, aprueba su celular en Usuarios → Equipos del personal.</li>
                <li>Mándalo por mensaje o imprímelo como tarjeta; no lo pegues en los salones.</li>
              </ul>
            </div>
          ) : <div className="qr-security">
            <strong><ShieldCheck size={16} /> Qué protege al sistema</strong>
            <ul>
              <li>El QR solo es la dirección del portal: no da acceso sin cuenta.</li>
              <li>Las cuentas nuevas esperan a que el personal las active.</li>
              <li>El panel del personal solo abre en equipos autorizados (Usuarios → Equipos del personal).</li>
              <li>Revisa de vez en cuando que nadie haya pegado otro QR encima.</li>
            </ul>
          </div>}

          {error && <div className="login-error">{error}</div>}

          {staff ? (
            <div className="qr-downloads">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadPng('', true)} disabled={!host}>
                <Download size={14} /> Descargar PNG
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyLink} disabled={!host}>
                <Copy size={14} /> {copied ? 'Enlace copiado' : 'Copiar enlace'}
              </button>
              {canShare && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={share} disabled={!host}>
                  <Share2 size={14} /> Compartir
                </button>
              )}
            </div>
          ) : <div className="qr-downloads">
            {ordered.map((v) => (
              <button key={v || 'general'} type="button" className="btn btn-secondary btn-sm" onClick={() => downloadPng(v)} disabled={!host}>
                <Download size={14} /> PNG {v ? `Aula ${v}` : 'general'}
              </button>
            ))}
          </div>}
        </div>

        <div className="qr-preview-wrap qr-no-print">
          {staff ? (
            host && <div className="qr-preview"><StaffCard url={staffUrl(host, port)} wifi={wifi} /></div>
          ) : <>
          <div className="qr-preview-tabs">
            {ordered.map((v) => (
              <button key={v || 'general'} type="button" className={`qr-preview-tab${preview === v ? ' active' : ''}`} onClick={() => setPreview(v)}>
                {v ? `Aula ${v}` : 'General'}
              </button>
            ))}
          </div>
          {host && ordered.length > 0 && (
            <div className="qr-preview">
              <Poster url={buildUrl(host, port, ordered.includes(preview) ? preview : ordered[0])}
                salon={ordered.includes(preview) ? preview : ordered[0]} wifi={wifi} />
            </div>
          )}
          </>}
        </div>
      </div>

      {/* Lo que sale en papel: un cartel por hoja (fuera del panel, directo en <body>) */}
      {createPortal(
        <div className="qr-print-area" aria-hidden="true">
          {host && (staff
            ? <StaffCard url={staffUrl(host, port)} wifi={wifi} />
            : ordered.map((v) => <Poster key={v || 'general'} url={buildUrl(host, port, v)} salon={v} wifi={wifi} />))}
        </div>,
        document.body
      )}
    </div>
  );
}
