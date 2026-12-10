// Carteles con QR para pegar en los salones. El QR solo lleva la dirección del
// portal de estudiantes (/student/qr?salon=A): no contiene ningún dato secreto
// ni da acceso a nada sin iniciar sesión.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, Network, Wifi, ScanLine, LogIn, ShieldCheck, AlertTriangle } from 'lucide-react';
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
const buildUrl = (host, port, salon) => {
  const path = `/student/qr${salon ? `?salon=${salon}` : ''}`;
  if (/^https?:\/\//.test(host)) return `${host.replace(/\/$/, '')}${path}`;
  const p = Number(port) === 80 || !port ? '' : `:${port}`;
  return `http://${host}${p}${path}`;
};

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

export default function QrPosters() {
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

  const downloadPng = (salon) => {
    const url = buildUrl(host, port, salon);
    const qr = makeQR(url, 'M');
    const scale = 16; const margin = 4; const n = (qr.size + margin * 2) * scale;
    const label = salon ? `Laboratorio de Redes · Aula ${salon}` : 'Laboratorio de Redes';
    const canvas = document.createElement('canvas');
    canvas.width = n; canvas.height = n + 90;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    qr.modules.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
    }));
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(label, n / 2, n + 30);
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText(url, n / 2, n + 70);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `qr-${salon ? `aula-${salon.toLowerCase()}` : 'general'}.png`;
    a.click();
  };

  return (
    <div className="animate-fade-in qr-page">
      <div className="flex-between qr-no-print" style={{ marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">QR para salones</h1>
          <p className="page-subtitle">Carteles para que los estudiantes entren al portal escaneando con su celular</p>
        </div>
        <Button data-guide="qr-print" icon={<Printer size={16} />} onClick={() => window.print()} disabled={!ordered.length || !host}>
          Imprimir {ordered.length > 1 ? `${ordered.length} carteles` : 'cartel'}
        </Button>
      </div>
      <SectionHelp section="/qr" />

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

          <div className="form-group">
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
          </div>

          <div className="form-group">
            <label className="form-label">Nombre de la red Wi-Fi (opcional)</label>
            <input className="form-input" value={wifi} maxLength={40} placeholder="p. ej. LAB-REDES"
              onChange={(e) => setWifi(e.target.value)} />
          </div>

          <div className="qr-security">
            <strong><ShieldCheck size={16} /> Qué protege al sistema</strong>
            <ul>
              <li>El QR solo es la dirección del portal: no da acceso sin cuenta.</li>
              <li>Las cuentas nuevas esperan a que el personal las active.</li>
              <li>El panel del personal solo abre en equipos autorizados (Usuarios → Equipos del personal).</li>
              <li>Revisa de vez en cuando que nadie haya pegado otro QR encima.</li>
            </ul>
          </div>

          {error && <div className="login-error">{error}</div>}

          <div className="qr-downloads">
            {ordered.map((v) => (
              <button key={v || 'general'} type="button" className="btn btn-secondary btn-sm" onClick={() => downloadPng(v)} disabled={!host}>
                <Download size={14} /> PNG {v ? `Aula ${v}` : 'general'}
              </button>
            ))}
          </div>
        </div>

        <div className="qr-preview-wrap qr-no-print">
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
        </div>
      </div>

      {/* Lo que sale en papel: un cartel por hoja (fuera del panel, directo en <body>) */}
      {createPortal(
        <div className="qr-print-area" aria-hidden="true">
          {host && ordered.map((v) => <Poster key={v || 'general'} url={buildUrl(host, port, v)} salon={v} wifi={wifi} />)}
        </div>,
        document.body
      )}
    </div>
  );
}
