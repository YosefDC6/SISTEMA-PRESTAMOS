import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera, ImagePlus, RotateCw, ScanLine, Settings2, CheckCircle, AlertTriangle, Trash2, Search, Eye, EyeOff, X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { paperAPI } from '../../api/paper';
import { inventoryAPI } from '../../api/inventory';
import { studentsAPI } from '../../api/students';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import CornerEditor from './CornerEditor';
import {
  detectCorners, detectOrientation, toGray, warpRGBA, analyze, canonicalSize, FORM_MATERIALS,
} from '../../utils/slipReader';
import { loadImage, rotateCanvas, canvasData, imageDataToCanvas, cropCanvas, toJpeg } from '../../utils/imageTools';
import { dayInput, fromLocalInput, toLocalInput } from '../../utils/dates';
import '../Inventory/Inventory.css';
import './PaperForm.css';
import './PaperRequests.css';

import SectionHelp from '../../components/ui/SectionHelp';
import { pl } from '../../utils/plural';
const KINDS = { sheet: 'Hoja completa (10 solicitudes)', slip: 'Una solicitud recortada' };

// ¿Hoja completa o solicitud suelta? Por la forma del cuadrilátero detectado.
function guessKind(corners) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = (d(corners[0], corners[1]) + d(corners[3], corners[2])) / 2;
  const h = (d(corners[0], corners[3]) + d(corners[1], corners[2])) / 2;
  return h / w > 0.9 ? 'sheet' : 'slip';
}

let keySeq = 0;

function newForm(slip, defaults) {
  const qty = {}, flagged = {};
  for (const c of slip.cells) if (c.filled) { qty[c.position] = '1'; flagged[c.position] = true; }
  return {
    student_id: '', student_match: null, requester_name: '', requester_career: '',
    classroom: 'A', classroom_description: '',
    date: defaults.date || '', time: '', due: '', notes: '',
    qty, flagged,
    others: slip.others.filter((o) => o.filled).map(() => ({ item_id: '', quantity: '1' })),
  };
}

// ── Configurar a qué artículo corresponde cada material impreso ──────
function MaterialsModal({ open, onClose, materials, items, onSaved, canEdit }) {
  const [map, setMap] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) { setMap(Object.fromEntries(materials.map((m) => [m.position, m.item_id ? String(m.item_id) : '']))); setError(''); }
  }, [open, materials]);

  // Sugerencia: artículo con nombre parecido
  const suggest = (label) => {
    const n = label.toLowerCase();
    return items.find((i) => i.name.toLowerCase() === n) || items.find((i) => i.name.toLowerCase().includes(n));
  };

  const save = async () => {
    setBusy(true); setError('');
    try {
      const saved = await paperAPI.saveMaterials(materials.map((m) => ({ position: m.position, item_id: map[m.position] || null })));
      onSaved(saved); onClose();
    } catch (e) { setError(e?.error || 'No se pudo guardar.'); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Materiales del formato" size="md"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        {canEdit && <Button onClick={save} loading={busy}>Guardar</Button>}
      </>}>
      <p className="form-hint" style={{ marginTop: 0 }}>
        Elige qué artículo del inventario corresponde a cada material impreso en la solicitud. Al guardar, esos artículos quedan marcados como «Se presta».
        {!canEdit && ' Solo un administrador puede cambiarlo.'}
      </p>
      <div className="paper-materials">
        {materials.map((m) => {
          const s = !map[m.position] && suggest(m.label);
          return (
            <div key={m.position} className="paper-material-row">
              <span className="paper-material-label">{m.label}</span>
              <div className="paper-material-select">
                <select className="form-input form-select" value={map[m.position] || ''} disabled={!canEdit}
                  onChange={(e) => setMap((x) => ({ ...x, [m.position]: e.target.value }))}>
                  <option value="">— Sin asignar —</option>
                  {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
                </select>
                {s && canEdit && (
                  <button type="button" className="paper-suggest" onClick={() => setMap((x) => ({ ...x, [m.position]: String(s.id) }))}>
                    Usar «{s.name}»
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {error && <div className="error-text">{error}</div>}
    </Modal>
  );
}

// ── Nombre con sugerencias de la base ───────────────────────────────
/**
 * Campo del nombre: mientras se escribe, sugiere alumnos con nombre parecido
 * (cuentas y préstamos anteriores) para llenar el número de control.
 */
function NameSearch({ value, disabled, onType, onPick }) {
  const [list, setList] = useState(null);     // null = sin buscar
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const q = value.trim();
    if (!open || q.replace(/[^a-zA-ZÀ-ÿ]/g, '').length < 3) { setList(null); return undefined; }
    const my = ++seq.current;
    const t = setTimeout(() => {
      studentsAPI.byName(q).then((r) => { if (my === seq.current) { setList(r); setActive(0); } }).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [value, open]);

  const pick = (m) => { onPick(m); setOpen(false); setList(null); };
  const onKey = (e) => {
    if (!list?.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(list.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(list[active]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="paper-name-search">
      <input className="form-input" value={value} disabled={disabled} autoComplete="off"
        placeholder="Escribe el nombre que viene en la hoja" role="combobox" aria-expanded={!!list?.length}
        onChange={(e) => { onType(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
      {open && list && (
        <ul className="paper-name-list" role="listbox">
          {list.length === 0 && (
            <li className="paper-name-none">Nadie con ese nombre. Si trae credencial, escribe el número de control; si no, se guarda solo con el nombre.</li>
          )}
          {list.map((m, i) => (
            <li key={`${m.control_number}-${m.source}`} role="option" aria-selected={i === active}
              className={i === active ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(m); }}
              onMouseEnter={() => setActive(i)}>
              <span className="paper-name-main">
                <strong>{m.full_name}</strong>
                <code>{m.control_number}</code>
              </span>
              <span className="paper-name-meta">
                {m.career || 'Sin carrera'}
                {m.source === 'loan' ? ' · sin cuenta, de un préstamo anterior' : m.status && m.status !== 'active' ? ' · cuenta sin activar' : ''}
                {m.overdue_loans > 0 && <em> · {m.overdue_loans} vencido{m.overdue_loans > 1 ? 's' : ''}</em>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Una solicitud detectada ──────────────────────────────────────────
function SlipCard({ entry, mode, materials, items, onChange, onSave, onDiscard }) {
  const { form } = entry;
  const set = (patch) => onChange({ ...entry, form: { ...form, ...patch } });
  const [zoom, setZoom] = useState(false);
  const itemName = (id) => items.find((i) => i.id === Number(id))?.name;

  const lookup = async () => {
    const cn = form.student_id.trim();
    if (!cn) return set({ student_match: null });
    try {
      const list = await studentsAPI.list({ search: cn });
      const s = list.find((x) => x.control_number === cn);
      set({
        student_match: s ? { full_name: s.full_name, career: s.career } : false,
        requester_name: form.requester_name || s?.full_name || '',
        requester_career: form.requester_career || s?.career || '',
      });
    } catch { /* sin conexión: se valida al guardar */ }
  };

  const disabled = entry.status === 'saving' || entry.status === 'saved';
  if (entry.status === 'saved') {
    return (
      <div className="paper-card paper-card--saved">
        <CheckCircle size={18} />
        <span className="paper-card-saved-text">
          {entry.result.message} {form.requester_name && `· ${form.requester_name}`}
        </span>
        <Link to="/loans" className="btn btn-secondary btn-sm">Ver préstamos</Link>
      </div>
    );
  }

  return (
    <div className={`paper-card${!entry.used ? ' paper-card--empty' : ''}`}>
      <div className="paper-card-head">
        <span className="paper-card-title">{entry.photoName} · solicitud {entry.index + 1}</span>
        {!entry.aligned && <span className="paper-warn"><AlertTriangle size={14} /> No se encontró bien la tabla: revisa las marcas</span>}
        <button type="button" className="inv-action-btn" title="Descartar" onClick={onDiscard} disabled={disabled}><X size={15} /></button>
      </div>

      <div className="paper-card-body">
        <button type="button" className="paper-slip-img" onClick={() => setZoom(true)} title="Ver en grande">
          <img src={entry.preview} alt="Recorte de la solicitud" />
        </button>

        <div className="paper-form">
          <div className="paper-grid">
            <div className="form-group paper-name-group">
              <label className="form-label">Nombre (como viene en la hoja){!form.student_id && ' *'}</label>
              {entry.nameImage && (
                <img className="paper-name-img" src={entry.nameImage} alt="Nombre escrito a mano en la solicitud" />
              )}
              <NameSearch value={form.requester_name} disabled={disabled}
                onType={(v) => set({ requester_name: v })}
                onPick={(m) => set({
                  requester_name: m.full_name, student_id: m.control_number,
                  requester_career: m.career || form.requester_career,
                  student_match: { full_name: m.full_name, career: m.career, fromName: true, source: m.source },
                })} />
            </div>
            <div className="form-group">
              <label className="form-label">No. de control {mode === 'active' ? '*' : ''}</label>
              <div className="paper-inline">
                <input className="form-input" value={form.student_id} disabled={disabled} inputMode="numeric"
                  onChange={(e) => set({ student_id: e.target.value, student_match: null })} onBlur={lookup}
                  placeholder="Se llena al elegir el nombre" />
                <button type="button" className="inv-action-btn" title="Buscar estudiante" onClick={lookup}><Search size={15} /></button>
              </div>
              {form.student_match && (
                <span className="form-hint paper-ok">
                  {form.student_match.source === 'loan' ? 'Sin cuenta; número de un préstamo anterior' : `Registrado: ${form.student_match.full_name}`}
                </span>
              )}
              {form.student_match === false && <span className="form-hint">No está registrado en el sistema; se guarda igual.</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Carrera</label>
              <input className="form-input" value={form.requester_career} disabled={disabled} onChange={(e) => set({ requester_career: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Aula *</label>
              <div className="paper-inline">
                <select className="form-input form-select" value={form.classroom} disabled={disabled} onChange={(e) => set({ classroom: e.target.value })}>
                  <option value="A">Aula A</option><option value="B">Aula B</option><option value="C">Aula C</option><option value="other">Otro</option>
                </select>
                {form.classroom === 'other' && (
                  <input className="form-input" placeholder="¿Cuál?" value={form.classroom_description} disabled={disabled}
                    onChange={(e) => set({ classroom_description: e.target.value })} />
                )}
              </div>
            </div>
            {mode === 'historical' ? (
              <>
                <div className="form-group">
                  <label className="form-label">Fecha de la solicitud *</label>
                  <input type="date" className="form-input" value={form.date} max={dayInput(0)} disabled={disabled} onChange={(e) => set({ date: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Hora</label>
                  <input type="time" className="form-input" value={form.time} disabled={disabled} onChange={(e) => set({ time: e.target.value })} />
                </div>
              </>
            ) : (
              <div className="form-group">
                <label className="form-label">Fecha límite</label>
                <input type="datetime-local" min={toLocalInput(new Date())} className="form-input" value={form.due} disabled={disabled} onChange={(e) => set({ due: e.target.value })} />
                <span className="form-hint">Vacío = hoy a las 23:59</span>
              </div>
            )}
          </div>

          <div className="paper-items">
            <span className="form-label">Material (las casillas marcadas tienen algo escrito: confirma la cantidad)</span>
            <div className="paper-items-grid">
              {materials.map((m) => {
                const val = form.qty[m.position] ?? '';
                const unmapped = !m.item_id;
                return (
                  <label key={m.position} className={`paper-item${form.flagged[m.position] ? ' paper-item--flag' : ''}${val && unmapped ? ' paper-item--bad' : ''}`}>
                    <span className="paper-item-name" title={m.item_name ? `${m.item_name} (${m.item_code})` : 'Sin artículo asignado'}>
                      {m.label}
                      {unmapped && <small> · sin asignar</small>}
                    </span>
                    <input type="number" min="0" className="form-input paper-qty" value={val} disabled={disabled}
                      onChange={(e) => set({ qty: { ...form.qty, [m.position]: e.target.value } })} />
                  </label>
                );
              })}
            </div>
            {form.others.map((o, i) => (
              <div key={i} className="paper-other">
                <span className="paper-item-name">Otro {i + 1}</span>
                <select className="form-input form-select" value={o.item_id} disabled={disabled}
                  onChange={(e) => set({ others: form.others.map((x, j) => (j === i ? { ...x, item_id: e.target.value } : x)) })}>
                  <option value="">Elige el artículo que escribieron…</option>
                  {items.filter((it) => it.lendable !== false || Number(it.id) === Number(o.item_id)).map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                </select>
                <input type="number" min="0" className="form-input paper-qty" value={o.quantity} disabled={disabled}
                  onChange={(e) => set({ others: form.others.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)) })} />
                <button type="button" className="inv-action-btn" title="Quitar" disabled={disabled}
                  onClick={() => set({ others: form.others.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="paper-add-other" disabled={disabled}
              onClick={() => set({ others: [...form.others, { item_id: '', quantity: '1' }] })}>+ Agregar otro artículo</button>
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Notas</label>
            <input className="form-input" value={form.notes} disabled={disabled} onChange={(e) => set({ notes: e.target.value })} />
          </div>

          {entry.error && <div className="error-text">{entry.error}</div>}
          <div className="paper-card-actions">
            <span className="form-hint">
              {(() => {
                const list = buildItems(form, materials);
                return list.items.length ? list.items.map((x) => `${itemName(x.item_id) || '?'} ×${x.quantity}`).join(', ') : 'Sin material';
              })()}
            </span>
            <Button onClick={onSave} loading={entry.status === 'saving'}>
              {mode === 'active' ? 'Registrar préstamo' : 'Guardar en historial'}
            </Button>
          </div>
        </div>
      </div>

      <Modal open={zoom} onClose={() => setZoom(false)} title={`Solicitud ${entry.index + 1}`} size="xl">
        <img src={entry.preview} alt="Solicitud" style={{ width: '100%', height: 'auto', display: 'block' }} />
      </Modal>
    </div>
  );
}

/** Cantidades del formulario → lista de artículos para el préstamo (suma repetidos). */
function buildItems(form, materials) {
  const sums = new Map(), problems = [];
  const add = (id, q, label) => {
    const n = Number(q);
    if (q === '' || q === undefined || n === 0) return;
    if (!Number.isInteger(n) || n < 0) { problems.push(`${label}: cantidad inválida`); return; }
    if (!id) { problems.push(`${label}: no tiene artículo asignado`); return; }
    sums.set(Number(id), (sums.get(Number(id)) || 0) + n);
  };
  for (const m of materials) add(m.item_id, form.qty[m.position], m.label);
  form.others.forEach((o, i) => add(o.item_id, o.quantity, `Otro ${i + 1}`));
  return { items: [...sums].map(([item_id, quantity]) => ({ item_id, quantity })), problems };
}

// ── Página ───────────────────────────────────────────────────────────
export default function PaperRequests() {
  const { isAdmin } = useAuth();
  const [mode, setMode] = useState('active');
  const [materials, setMaterials] = useState(FORM_MATERIALS.map((label, position) => ({ position, label, item_id: null })));
  const [items, setItems] = useState([]);
  const [matOpen, setMatOpen] = useState(false);
  const [photos, setPhotos] = useState([]);          // pendientes de leer
  const [current, setCurrent] = useState(null);      // { name, canvas, src, corners, kind }
  const [entries, setEntries] = useState([]);        // solicitudes detectadas
  const [showEmpty, setShowEmpty] = useState(false);
  const [defaultDate, setDefaultDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const camRef = useRef(null), fileRef = useRef(null);

  useEffect(() => {
    paperAPI.materials().then(setMaterials).catch(() => {});
    inventoryAPI.list().then((l) => setItems(l.filter((i) => i.active !== false))).catch(() => {});
  }, []);
  const unmapped = materials.filter((m) => !m.item_id).length;

  // Abre la foto y, si viene de lado o al revés, la endereza sola
  // (prueba las 4 orientaciones y ve en cuál encajan las líneas de la tabla).
  const openPhoto = async (file) => {
    let canvas = await loadImage(file);
    let corners = detectCorners(toGray(canvasData(canvas)));
    let kind = guessKind(corners);
    let turned = 0;
    const o = detectOrientation(canvasData(canvas), corners);
    if (o) {
      kind = o.kind;
      turned = o.turns;
      if (turned) {
        for (let i = 0; i < turned; i++) canvas = rotateCanvas(canvas);
        corners = detectCorners(toGray(canvasData(canvas)));
      }
    }
    return { name: file.name || 'Foto', canvas, src: canvas.toDataURL('image/jpeg', 0.8), corners, kind, turned };
  };

  const addFiles = async (fileList) => {
    const files = [...(fileList || [])];
    if (!files.length) return;
    setError(''); setBusy(true);
    try {
      const [first, ...rest] = files;
      setCurrent(await openPhoto(first));
      setPhotos((p) => [...p, ...rest]);
    } catch (e) {
      setError(e.message || 'No se pudo abrir la imagen.');
    } finally {
      setBusy(false);
      if (camRef.current) camRef.current.value = '';
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const nextPhoto = async () => {
    if (!photos.length) { setCurrent(null); return; }
    const [f, ...rest] = photos;
    setPhotos(rest);
    try { setCurrent(await openPhoto(f)); } catch (e) { setError(e.message); setCurrent(null); }
  };

  const rotate = () => {
    const canvas = rotateCanvas(current.canvas);
    const corners = detectCorners(toGray(canvasData(canvas)));
    setCurrent({ ...current, canvas, src: canvas.toDataURL('image/jpeg', 0.8), corners, kind: guessKind(corners), turned: 0 });
  };

  const read = () => {
    setBusy(true); setError('');
    // Deja que se pinte el indicador antes del cálculo
    setTimeout(async () => {
      try {
        const { width, height, scale } = canonicalSize(current.kind);
        const warped = warpRGBA(canvasData(current.canvas), current.corners, width, height);
        const slips = analyze(toGray(warped), current.kind, scale);
        const wc = imageDataToCanvas(warped);
        const found = slips.map((s) => {
          const crop = cropCanvas(wc, s.box, 1100);
          const { x0, y0, k } = crop.offset;
          // Vista con marcas en lo que tiene tinta (la foto que se guarda va limpia)
          const view = document.createElement('canvas');
          view.width = crop.width; view.height = crop.height;
          const ctx = view.getContext('2d');
          ctx.drawImage(crop, 0, 0);
          ctx.lineWidth = 2;
          const mark = (b, color) => {
            ctx.strokeStyle = color;
            ctx.strokeRect((b.x0 - x0) * k, (b.y0 - y0) * k, (b.x1 - b.x0) * k, (b.y1 - b.y0) * k);
          };
          // Renglón del nombre (letra a mano), para leerlo junto al campo
          const nb = s.fields.name.box;
          const hY = nb.y1 - nb.y0;
          const nameCrop = cropCanvas(wc, { x0: nb.x0 - 6, x1: nb.x1, y0: nb.y0 - hY * 0.1, y1: nb.y1 + hY * 0.3 }, 900, 2);
          s.cells.forEach((c) => c.filled && mark(c.box, '#e67e22'));
          s.others.forEach((o) => o.filled && mark(o.box, '#8e44ad'));
          return {
            key: ++keySeq, photoName: current.name, index: s.index, used: s.used, aligned: s.aligned,
            image: toJpeg(crop, 900_000), preview: view.toDataURL('image/jpeg', 0.85),
            nameImage: s.fields.name.filled ? nameCrop.toDataURL('image/jpeg', 0.85) : null,
            form: newForm(s, { date: defaultDate }), status: 'pending', error: '',
          };
        });
        setEntries((e) => [...e, ...found]);
        if (!found.some((f) => f.used)) setError('No se detectó ninguna solicitud llena. Revisa las esquinas o el tipo de foto, o activa "Mostrar vacías".');
        if (found.length && found.filter((f) => !f.aligned).length > found.length / 2)
          setError('No se reconoció bien el formato. Ajusta las esquinas a la orilla del papel o gira la foto.');
        await nextPhoto();
      } catch (e) {
        setError(e.message || 'No se pudo leer la foto.');
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const update = (key, entry) => setEntries((list) => list.map((e) => (e.key === key ? entry : e)));

  const save = async (entry) => {
    const f = entry.form;
    const { items: list, problems } = buildItems(f, materials);
    const fail = (msg) => update(entry.key, { ...entry, error: msg });
    if (problems.length) return fail(problems.join('. '));
    if (!list.length) return fail('Escribe la cantidad de al menos un material.');
    if (mode === 'active' && !f.student_id.trim()) return fail('Falta el número de control: elige al alumno en las sugerencias del nombre o escríbelo de la credencial.');
    if (!f.student_id.trim() && !f.requester_name.trim()) return fail('Escribe el número de control o el nombre.');
    if (mode === 'historical' && !f.date) return fail('Escribe la fecha de la solicitud.');
    if (f.classroom === 'other' && !f.classroom_description.trim()) return fail('Escribe cuál aula.');
    update(entry.key, { ...entry, status: 'saving', error: '' });
    try {
      const result = await paperAPI.createLoan({
        mode,
        student_id: f.student_id.trim(), requester_name: f.requester_name.trim(), requester_career: f.requester_career.trim(),
        classroom: f.classroom, classroom_description: f.classroom_description.trim(),
        date: f.date || undefined, time: f.time || undefined,
        due_date: mode === 'active' && f.due ? fromLocalInput(f.due) : undefined,
        notes: f.notes.trim(), items: list, image: entry.image,
      });
      update(entry.key, { ...entry, status: 'saved', result });
      if (mode === 'historical' && f.date) setDefaultDate(f.date);
    } catch (e) {
      update(entry.key, { ...entry, status: 'pending', error: e?.error || 'No se pudo guardar.' });
    }
  };

  const visible = useMemo(() => entries.filter((e) => e.status !== 'discarded' && (showEmpty || e.used || e.status === 'saved')), [entries, showEmpty]);
  const hiddenEmpty = entries.filter((e) => !e.used && e.status === 'pending').length;
  const pendingCount = entries.filter((e) => e.used && e.status === 'pending').length;

  const switchMode = (m) => {
    if (m === mode) return;
    if (pendingCount && !window.confirm('Hay solicitudes sin guardar. ¿Cambiar de modo de todas formas? Se conservarán en la lista.')) return;
    setMode(m);
  };

  return (
    <div className="animate-fade-in paper-page">
      <div className="flex-between" style={{ marginBottom: 18 }}>
        <div className="page-head-text">
          <h1 className="page-title">Solicitudes en papel</h1>
          <p className="page-subtitle">Toma foto del formato de Solicitud de material y captura los préstamos en segundos.</p>
        </div>
        <Button variant="secondary" icon={<Settings2 size={16} />} onClick={() => setMatOpen(true)}>
          Materiales del formato{unmapped ? ` (${unmapped} sin asignar)` : ''}
        </Button>
      </div>
      <SectionHelp section="/paper" />

      <div className="paper-modes">
        <button type="button" className={`paper-mode${mode === 'active' ? ' paper-mode--on' : ''}`} onClick={() => switchMode('active')}>
          <strong>Préstamo nuevo</strong>
          <span>El estudiante deja su solicitud y credencial. Se descuenta del inventario.</span>
        </button>
        <button type="button" className={`paper-mode${mode === 'historical' ? ' paper-mode--on' : ''}`} onClick={() => switchMode('historical')}>
          <strong>Solicitudes viejas</strong>
          <span>Pasar al historial hojas archivadas que ya se devolvieron. No mueve existencias.</span>
        </button>
      </div>

      {unmapped > 0 && (
        <div className="alert-banner alert-banner--warning">
          <span className="alert-banner-content">
            <AlertTriangle size={16} />
            <span>{pl(unmapped, 'material', 'materiales')} del formato sin artículo asignado. {isAdmin ? 'Asígnalos en "Materiales del formato".' : 'Pide a un administrador que los asigne.'}</span>
          </span>
        </div>
      )}

      {!current && (
        <div className="paper-upload">
          <ScanLine size={34} />
          <p>Foto de la <strong>hoja completa</strong> (10 solicitudes) o de <strong>una solicitud recortada</strong>.
            Ponla sobre una superficie oscura, con buena luz y sin sombras.</p>
          <div className="paper-upload-actions">
            <Button data-guide="paper-photo" icon={<Camera size={16} />} onClick={() => camRef.current?.click()} loading={busy}>Tomar foto</Button>
            <Button variant="secondary" icon={<ImagePlus size={16} />} onClick={() => fileRef.current?.click()} disabled={busy}>Elegir imágenes</Button>
          </div>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => addFiles(e.target.files)} />
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
          {mode === 'historical' && (
            <label className="paper-default-date">
              Fecha para las siguientes solicitudes:
              <input type="date" className="form-input" value={defaultDate} max={dayInput(0)} onChange={(e) => setDefaultDate(e.target.value)} />
            </label>
          )}
        </div>
      )}

      {current && (
        <div className="paper-adjust">
          <div className="paper-adjust-bar">
            <span className="paper-adjust-title">{current.name}{photos.length ? ` · faltan ${pl(photos.length, 'foto', 'fotos')}` : ''}</span>
            <select className="form-input form-select paper-kind" value={current.kind} onChange={(e) => setCurrent({ ...current, kind: e.target.value })}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <Button variant="secondary" icon={<RotateCw size={15} />} onClick={rotate} disabled={busy}>Girar</Button>
            <Button variant="secondary" icon={<Trash2 size={15} />} onClick={nextPhoto} disabled={busy}>Quitar esta foto</Button>
            {photos.length > 0 && <Button variant="secondary" icon={<X size={15} />} onClick={() => { setPhotos([]); setCurrent(null); }} disabled={busy}>Quitar todas</Button>}
            <Button icon={<ScanLine size={15} />} onClick={read} loading={busy}>Leer solicitudes</Button>
          </div>
          {current.turned > 0 && (
            <p className="paper-turned"><RotateCw size={14} /> La foto venía {current.turned === 2 ? 'al revés' : 'de lado'}; ya se enderezó. Si quedó mal, usa «Girar».</p>
          )}
          <p className="form-hint" style={{ margin: '0 0 8px' }}>
            Arrastra los 4 círculos a las esquinas {current.kind === 'sheet' ? 'de la hoja' : 'de la solicitud (la línea punteada)'}.
            La línea gruesa debe quedar arriba, del lado de «Fecha / Aula».
          </p>
          <CornerEditor src={current.src} width={current.canvas.width} height={current.canvas.height}
            corners={current.corners} onChange={(corners) => setCurrent({ ...current, corners })} />
        </div>
      )}

      {error && <div className="inv-error">{error}</div>}

      {entries.length > 0 && (
        <div className="paper-results">
          <div className="paper-results-bar">
            <h2 className="paper-results-title">Solicitudes detectadas{pendingCount ? ` · ${pendingCount} por guardar` : ''}</h2>
            {hiddenEmpty > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowEmpty((v) => !v)}>
                {showEmpty ? <EyeOff size={14} /> : <Eye size={14} />} {showEmpty ? 'Ocultar vacías' : `Mostrar vacías (${hiddenEmpty})`}
              </button>
            )}
          </div>
          {visible.map((e) => (
            <SlipCard key={e.key} entry={e} mode={mode} materials={materials} items={items}
              onChange={(x) => update(e.key, x)} onSave={() => save(e)}
              onDiscard={() => update(e.key, { ...e, status: 'discarded' })} />
          ))}
        </div>
      )}

      <MaterialsModal open={matOpen} onClose={() => setMatOpen(false)} materials={materials} items={items}
        onSaved={setMaterials} canEdit={isAdmin} />
    </div>
  );
}
