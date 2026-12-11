// Panel de uso: qué se presta más, cuándo hay más movimiento y en qué aulas.
// Ayuda a decidir qué comprar, qué reparar primero y cuándo poner más gente.
import { useEffect, useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import SectionHelp from '../../components/ui/SectionHelp';
import { reportsAPI } from '../../api/reports';
import './Usage.css';

const PRESETS = [
  { days: 30, label: 'Último mes' },
  { days: 61, label: 'Bimestre' },
  { days: 122, label: 'Semestre' },
];
const DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n) => ymd(new Date(Date.now() - n * 86400000));

export default function Usage() {
  const [days, setDays] = useState(61);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const from = daysAgo(days);
  const to = daysAgo(0);

  useEffect(() => {
    setData(null); setError('');
    reportsAPI.period({ from, to, top: 20 }).then(setData).catch((e) => setError(e?.error || 'No se pudo cargar.'));
  }, [from, to]);

  return (
    <div className="animate-fade-in usage">
      <div className="flex-between" style={{ marginBottom: 18, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Uso del laboratorio</h1>
          <p className="page-subtitle">Qué se presta más, cuándo y dónde</p>
        </div>
        <div className="usage-presets" role="group" aria-label="Periodo">
          {PRESETS.map((p) => (
            <button key={p.days} type="button" className={days === p.days ? 'on' : ''} onClick={() => setDays(p.days)}>{p.label}</button>
          ))}
        </div>
      </div>
      <SectionHelp section="/usage" />

      {error && <div className="error-text">{error}</div>}
      {!data && !error && <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>}
      {data && data.loans.loans === 0 && (
        <div className="empty-state"><BarChart3 size={44} /><p>No hubo préstamos en este periodo.</p></div>
      )}
      {data && data.loans.loans > 0 && <Panels data={data} from={from} to={to} />}
    </div>
  );
}

function Panels({ data, from, to }) {
  const p = data.punctuality;
  return (
    <>
      <div className="usage-kpis">
        <Kpi value={data.loans.loans} label="préstamos" />
        <Kpi value={data.loans.units} label="piezas prestadas" />
        <Kpi value={data.loans.students} label="alumnos distintos" />
        <Kpi value={p.on_time + p.late ? `${Math.round((p.on_time / (p.on_time + p.late)) * 100)} %` : '—'} label="devueltos a tiempo" />
      </div>

      <section className="usage-card">
        <h2>Préstamos por día</h2>
        <DailyBars rows={data.by_day} from={from} to={to} />
      </section>

      <div className="usage-two">
        <section className="usage-card">
          <h2>¿A qué hora hay más movimiento?</h2>
          <p className="usage-hint">Préstamos registrados por día de la semana y hora. Más oscuro = más préstamos.</p>
          <Heatmap rows={data.by_hour} />
        </section>
        <section className="usage-card">
          <h2>Por aula</h2>
          <HBars rows={data.classrooms.map((c) => ({ label: c.classroom, value: c.loans }))} unit="préstamos" />
          <h2 style={{ marginTop: 22 }}>Cómo regresó el material</h2>
          <ReturnStates r={data.returns} />
        </section>
      </div>

      <section className="usage-card">
        <h2>Lo más prestado</h2>
        <p className="usage-hint">Veces que salió en un préstamo. Si algo siempre está en la lista y casi nunca hay disponible, conviene comprar más.</p>
        <HBars rows={data.top_items.map((i) => ({ label: i.name, sub: i.code, value: i.times, extra: `${i.units} piezas` }))} unit="veces" />
      </section>
    </>
  );
}

const Kpi = ({ value, label }) => <div className="usage-kpi"><strong>{value}</strong><span>{label}</span></div>;

// Columnas por día (los días sin préstamos también salen, en cero)
function DailyBars({ rows, from, to }) {
  const [hover, setHover] = useState(null);
  const series = useMemo(() => {
    const m = new Map(rows.map((r) => [r.day, r.loans]));
    const out = [];
    for (let d = new Date(`${from}T12:00:00`); ymd(d) <= to; d = new Date(d.getTime() + 86400000)) out.push({ day: ymd(d), n: m.get(ymd(d)) || 0, dow: d.getDay() });
    return out;
  }, [rows, from, to]);
  const max = Math.max(1, ...series.map((s) => s.n));
  const total = series.reduce((a, s) => a + s.n, 0);
  const busiest = series.reduce((a, s) => (s.n > a.n ? s : a), series[0]);
  const label = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  return (
    <div className="daily">
      <p className="usage-hint">{total} préstamos · el día con más fue el {label(busiest.day)} ({busiest.n})</p>
      <div className="daily-plot">
        <div className="daily-axis">{[...ticks].reverse().map((t) => <span key={t}>{t}</span>)}</div>
        <div className="daily-bars" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => <i key={t} className="daily-grid" style={{ bottom: `${(t / max) * 100}%` }} />)}
          {series.map((s, i) => (
            <div key={s.day} className={`daily-col${s.dow === 0 || s.dow === 6 ? ' weekend' : ''}`}
              onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${label(s.day)}: ${s.n} préstamos`}>
              <span className="daily-bar" style={{ height: `${(s.n / max) * 100}%` }} />
            </div>
          ))}
          {hover !== null && (
            <div className="usage-tip" style={{ left: `${((hover + 0.5) / series.length) * 100}%` }}>
              <strong>{series[hover].n}</strong> préstamos<br />{label(series[hover].day)}
            </div>
          )}
        </div>
      </div>
      <div className="daily-x">
        <span>{label(series[0].day)}</span><span>{label(series[series.length - 1].day)}</span>
      </div>
    </div>
  );
}

// Mapa de calor día × hora (una sola tonalidad, de clara a oscura)
function Heatmap({ rows }) {
  const [hover, setHover] = useState(null);
  const m = new Map(rows.map((r) => [`${r.dow}-${r.hour}`, r.loans]));
  const hours = rows.length ? [Math.min(7, ...rows.map((r) => r.hour)), Math.max(20, ...rows.map((r) => r.hour))] : [7, 20];
  const hs = Array.from({ length: hours[1] - hours[0] + 1 }, (_, k) => hours[0] + k);
  const dows = [1, 2, 3, 4, 5, ...(rows.some((r) => r.dow >= 6) ? [6, 7] : [])];
  const max = Math.max(1, ...rows.map((r) => r.loans));
  const level = (n) => (n === 0 ? 0 : Math.min(5, Math.ceil((n / max) * 5)));
  return (
    <div className="heat-scroll">
    <div className="heat" style={{ '--cols': hs.length }} onMouseLeave={() => setHover(null)}>
      <span />
      {hs.map((h) => <span key={h} className="heat-h">{h % 2 === 0 ? h : ''}</span>)}
      {dows.map((d) => (
        <div key={d} className="heat-row">
          <span className="heat-d">{DOW[d - 1]}</span>
          {hs.map((h) => {
            const n = m.get(`${d}-${h}`) || 0;
            return (
              <span key={h} className={`heat-cell l${level(n)}`} tabIndex={0}
                onClick={() => setHover({ d, h, n })}
                onMouseEnter={() => setHover({ d, h, n })} onFocus={() => setHover({ d, h, n })}
                aria-label={`${DOW[d - 1]} ${h}:00, ${n} préstamos`} />
            );
          })}
        </div>
      ))}
      <p className="heat-read" aria-live="polite">
        {hover ? <><strong>{DOW[hover.d - 1]} de {hover.h}:00 a {hover.h + 1}:00</strong> · {hover.n} préstamos</> : 'Pasa el mouse o toca un cuadro para ver cuántos.'}
      </p>
    </div>
    </div>
  );
}

// Barras horizontales con el nombre y el valor escritos
function HBars({ rows, unit }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="usage-hint">Sin datos.</p>;
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.label + (r.sub || '')} title={`${r.label}: ${r.value} ${unit}${r.extra ? ` · ${r.extra}` : ''}`}>
          <span className="hbars-label">{r.label}{r.sub && <code>{r.sub}</code>}</span>
          <span className="hbars-track"><span style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="hbars-value">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

const STATES = [
  { key: 'functional', label: 'Bien', cls: 'good' },
  { key: 'review', label: 'Para revisión', cls: 'warn' },
  { key: 'incomplete', label: 'Incompletas', cls: 'warn' },
  { key: 'damaged', label: 'Dañadas', cls: 'bad' },
];
function ReturnStates({ r }) {
  const total = STATES.reduce((a, s) => a + (r[s.key] || 0), 0);
  if (!total) return <p className="usage-hint">Sin devoluciones en el periodo.</p>;
  return (
    <ul className="rstates">
      {STATES.map((s) => (
        <li key={s.key}>
          <span className={`rstates-dot ${s.cls}`} aria-hidden="true" />
          <span>{s.label}</span>
          <strong>{r[s.key] || 0}</strong>
          <span className="rstates-pct">{Math.round(((r[s.key] || 0) / total) * 100)} %</span>
        </li>
      ))}
    </ul>
  );
}
