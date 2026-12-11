import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Search, Edit2, Trash2, ToggleLeft, Package, Download, Tag, Wrench, History, Upload, MapPin } from 'lucide-react';
import { inventoryAPI } from '../../api/inventory';
import { categoriesAPI } from '../../api/categories';
import { useAuth } from '../../context/AuthContext';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import ItemModal from './ItemModal';
import UnitsModal from './UnitsModal';
import LabelsModal from './LabelsModal';
import ImportModal from '../../components/ImportModal';
import { conditionOf } from './conditions';
import ItemHistoryModal from './ItemHistoryModal';
import { codeMatches } from '../../utils/scanCode';
import { useFeatures } from '../../utils/features';

import './Inventory.css';

import SectionHelp from '../../components/ui/SectionHelp';
import { pl } from '../../utils/plural';
// Columnas que entiende "Importar Excel" (aliases = otros nombres con los que suelen venir)
const IMPORT_FIELDS = [
  { key: 'code', label: 'Código', aliases: ['clave', 'id', 'codigo interno'], hint: 'Vacío = código automático' },
  { key: 'name', label: 'Nombre', required: true, aliases: ['articulo', 'equipo', 'descripcion', 'bien', 'producto', 'material'], example: 'Cable de consola' },
  { key: 'category_id', label: 'Categoría', type: 'category', aliases: ['categoria', 'tipo', 'clasificacion', 'grupo'] },
  { key: 'total_qty', label: 'Cantidad', type: 'number', aliases: ['cant', 'piezas', 'unidades', 'existencia', 'total'], example: '1', hint: 'Vacío = 1' },
  { key: 'lendable', label: 'Se presta', type: 'yesno', aliases: ['prestamo', 'para prestamo', 'prestable', 'se presta'], example: 'Sí', hint: 'Sí o No. Vacío = No', ask: '¿Lo de este archivo se presta a los alumnos?', askHint: 'Si no eliges, todo entra como «No se presta» y luego lo activas en la lista.' },
  { key: 'brand', label: 'Marca', aliases: ['fabricante'], example: 'Cisco' },
  { key: 'model', label: 'Modelo', aliases: ['no parte', 'numero de parte'], example: 'WS-C2960' },
  { key: 'serial_number', label: 'Número de serie', aliases: ['serie', 'no serie', 'num serie', 'serial', 's n', 'sn'] },
  { key: 'inventory_number', label: 'No. de inventario', aliases: ['numero de inventario', 'inventario', 'no inventario', 'folio', 'activo fijo'] },
  { key: 'location', label: 'Ubicación', aliases: ['lugar', 'area', 'rack', 'gabinete', 'ubicacion fisica'], example: 'Rack 1' },
  { key: 'condition', label: 'Estado físico', type: 'choice', options: ['Bueno', 'Regular', 'Dañado', 'De baja'], optionAliases: { Bueno: ['bien', 'buena', 'funcional', 'ok', 'nuevo', 'excelente', 'good'], Regular: ['usado', 'desgastado', 'fair'], Dañado: ['danada', 'malo', 'mala', 'descompuesto', 'falla', 'reparacion', 'en reparacion', 'damaged'], 'De baja': ['baja', 'fuera de servicio', 'obsoleto', 'perdido', 'retired'] }, aliases: ['estado', 'condicion', 'estado fisico'], example: 'Bueno', hint: 'Bueno, Regular, Dañado o De baja' },
  { key: 'responsible', label: 'Responsable', aliases: ['resguardo', 'resguardante', 'encargado'] },
  { key: 'acquired_at', label: 'Fecha de adquisición', type: 'date', aliases: ['fecha', 'fecha alta', 'fecha de compra', 'adquisicion'], example: '2024-01-15' },
  { key: 'description', label: 'Descripción para alumnos', aliases: ['detalle', 'uso'] },
  { key: 'min_stock', label: 'Stock mínimo', type: 'number', aliases: ['minimo', 'stock minimo'] },
  { key: 'observations', label: 'Observaciones', aliases: ['notas', 'comentarios', 'nota'] },
];

const LEND_FILTERS = [
  { value: '', label: 'Todo' },
  { value: 'true', label: 'Se presta' },
  { value: 'false', label: 'No se presta' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'available', label: 'Disponible' },
  { value: 'loaned', label: 'Prestado' },
  { value: 'review', label: 'Por revisión' },
  { value: 'out_of_service', label: 'Fuera de servicio' },
];

export default function Inventory() {
  const { isAdmin, user } = useAuth();
  const location = useLocation();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterStatus, setFilterStatus] = useState(location.state?.status || '');
  const [onlyUnits, setOnlyUnits] = useState(!!location.state?.units);
  const [onlyLow, setOnlyLow] = useState(!!location.state?.low);
  const [filterLend, setFilterLend] = useState(location.state?.lendable ?? '');
  const [lendBusy, setLendBusy] = useState(null);
  const [sortBy, setSortBy] = useState('name_asc');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [statusModal, setStatusModal] = useState(null);
  const [deleteModal, setDeleteModal] = useState(null);
  const [unitsItem, setUnitsItem] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [labelsOpen, setLabelsOpen] = useState(false);
  const { scanner } = useFeatures();   // lector de códigos (ESCANER=on en .env)
  const [importOpen, setImportOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [error, setError] = useState('');

  const downloadPDF = async () => {
    setPdfLoading(true);
    try {
      const allItems = await inventoryAPI.list();
      const sortedAllItems = [...allItems].sort((a, b) => a.name.localeCompare(b.name));
      // La librería de PDF se baja solo cuando se usa (pesa ~350 KB)
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

      const burgundyColor = [74, 20, 38];
      const goldColor = [168, 116, 15];

      doc.setFillColor(...burgundyColor);
      doc.rect(0, 0, 297, 24, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('LABORATORIO DE REDES', 15, 10);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text('Sistema de préstamos e inventario', 15, 15);

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('INVENTARIO DEL LABORATORIO', 282, 12, { align: 'right' });

      doc.setTextColor(80, 80, 80);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);

      const dateStr = new Date().toLocaleString('es-MX', {
        year: 'numeric', month: 'long', day: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });

      doc.text(`Fecha de generación: ${dateStr}`, 15, 32);
      if (user?.full_name) {
        doc.text(`Generado por: ${user.full_name}`, 15, 37);
      }

      const totalItems = sortedAllItems.length;
      const totalQtySum = sortedAllItems.reduce((acc, curr) => acc + (curr.total_qty || 0), 0);
      const availQtySum = sortedAllItems.reduce((acc, curr) => acc + (curr.available_qty || 0), 0);

      doc.text(`Total de artículos registrados: ${totalItems}`, 180, 32);
      doc.text(`Stock Total (Disponible / Total): ${availQtySum} / ${totalQtySum}`, 180, 37);

      doc.setDrawColor(...goldColor);
      doc.setLineWidth(0.5);
      doc.line(15, 42, 282, 42);

      const tableColumns = [
        { header: 'Código', dataKey: 'code' },
        { header: 'Artículo', dataKey: 'name' },
        { header: 'Categoría', dataKey: 'category' },
        { header: 'Modelo', dataKey: 'model' },
        { header: 'Ubicación', dataKey: 'location' },
        { header: 'Se presta', dataKey: 'lendable' },
        { header: 'Disp.', dataKey: 'available_qty' },
        { header: 'Prest.', dataKey: 'loaned_qty' },
        { header: 'Rev./Dañ.', dataKey: 'out_qty' },
        { header: 'Total', dataKey: 'total_qty' },
        { header: 'Estado', dataKey: 'status' }
      ];

      const statusMap = {
        available: 'Disponible',
        loaned: 'Prestado',
        review: 'Por revisión',
        out_of_service: 'Fuera de servicio'
      };

      const tableRows = sortedAllItems.map(item => ({
        code: item.code || '—',
        name: item.name || '—',
        category: item.category_name || '—',
        model: item.model || '—',
        location: item.location || '—',
        lendable: item.lendable !== false ? 'Sí' : 'No',
        available_qty: String(item.available_qty),
        loaned_qty: String(item.loaned_qty ?? 0),
        out_qty: `${item.review_qty || 0} / ${item.damaged_qty || 0}`,
        total_qty: String(item.total_qty),
        status: statusMap[item.status] || item.status || '—'
      }));

      autoTable(doc, {
        startY: 45,
        columns: tableColumns,
        body: tableRows,
        theme: 'striped',
        headStyles: { fillColor: burgundyColor, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9, halign: 'left' },
        bodyStyles: { fontSize: 8.5, textColor: [45, 45, 58] },
        alternateRowStyles: { fillColor: [246, 243, 245] },
        columnStyles: {
          code: { cellWidth: 24, fontStyle: 'bold' },
          name: { cellWidth: 42 },
          category: { cellWidth: 28 },
          model: { cellWidth: 26 },
          location: { cellWidth: 38 },
          lendable: { cellWidth: 18, halign: 'center' },
          available_qty: { cellWidth: 14, halign: 'center' },
          loaned_qty: { cellWidth: 14, halign: 'center' },
          out_qty: { cellWidth: 18, halign: 'center' },
          total_qty: { cellWidth: 14, halign: 'center' },
          status: { cellWidth: 26 }
        },
        margin: { left: 15, right: 15, bottom: 20 },
        didDrawPage: (data) => {
          const pageCount = doc.internal.getNumberOfPages();
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(150, 150, 150);
          doc.text(`Página ${data.pageNumber} de ${pageCount}`, 282, 200, { align: 'right' });
          doc.text('Laboratorio de Redes - Instituto Tecnológico', 15, 200);
        }
      });

      const formattedDate = new Date().toISOString().slice(0, 10);
      doc.save(`inventario_${formattedDate}.pdf`);
    } catch (err) {
      console.error(err);
      setError('Error al generar el PDF del inventario');
    } finally {
      setPdfLoading(false);
    }
  };

  useEffect(() => {
    if (location.state?.status !== undefined) setFilterStatus(location.state.status || '');
    if (location.state?.units) setOnlyUnits(true);
    if (location.state?.low) setOnlyLow(true);
  }, [location.state]);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      inventoryAPI.list({ search, category: filterCat, status: filterStatus, lowStock: onlyLow ? 'true' : undefined, lendable: filterLend || undefined }),
      categoriesAPI.list()
    ])
      .then(([its, cats]) => { setItems(its); setCategories(cats); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [search, filterCat, filterStatus, onlyLow, filterLend]);

  const toggleLendable = async (item) => {
    setLendBusy(item.id); setError('');
    try {
      const r = await inventoryAPI.setLendable(item.id, !item.lendable);
      setItems((list) => list.map((i) => (i.id === item.id ? { ...i, lendable: r.lendable, visible_to_students: r.lendable ? true : i.visible_to_students } : i)));
    } catch (e) { setError(e?.error || 'No se pudo cambiar.'); }
    finally { setLendBusy(null); }
  };

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const handleSaved = () => { setModalOpen(false); setEditing(null); load(); };

  const handleStatusChange = async () => {
    if (!statusModal) return;
    setActionLoading(true);
    try {
      await inventoryAPI.changeStatus(statusModal.id, statusModal.newStatus);
      load();
    } catch (e) { setError(e?.error || 'Error'); }
    finally { setActionLoading(false); setStatusModal(null); }
  };

  const handleDelete = async () => {
    if (!deleteModal) return;
    setActionLoading(true);
    try { await inventoryAPI.delete(deleteModal.id); load(); }
    catch (e) { setError(e?.error || 'Error'); }
    finally { setActionLoading(false); setDeleteModal(null); }
  };

  const toggleSelect = (id) => setSelected(s => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const visibleItems = items.filter(i => !onlyUnits || (i.review_qty || 0) + (i.damaged_qty || 0) > 0);

  const sortedItems = [...visibleItems].sort((a, b) => {
    switch (sortBy) {
      case 'name_asc': return a.name.localeCompare(b.name);
      case 'name_desc': return b.name.localeCompare(a.name);
      case 'code_asc': return a.code.localeCompare(b.code);
      case 'code_desc': return b.code.localeCompare(a.code);
      case 'qty_asc': return a.available_qty - b.available_qty;
      case 'qty_desc': return b.available_qty - a.available_qty;
      case 'total_asc': return a.total_qty - b.total_qty;
      case 'total_desc': return b.total_qty - a.total_qty;
      default: return 0;
    }
  });

  const allSelected = sortedItems.length > 0 && sortedItems.every(i => selected.has(i.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(sortedItems.map(i => i.id)));
  const labelItems = items.filter(i => selected.has(i.id));

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Inventario</h1>
          <p className="page-subtitle">Todo lo del laboratorio · {pl(sortedItems.length, 'artículo', 'artículos')}{filterLend === '' ? ` · ${items.filter(i => i.lendable !== false).length} se prestan` : ''}</p>
        </div>
        <div className="flex-gap" style={{ flexWrap: 'wrap' }}>
          {scanner && (
            <Button
              variant="secondary"
              data-guide="inv-labels"
              icon={<Tag size={16} />}
              onClick={() => setLabelsOpen(true)}
              disabled={!selected.size}
              title={selected.size ? '' : 'Selecciona artículos con la casilla de la izquierda'}
            >
              Etiquetas{selected.size ? ` (${selected.size})` : ''}
            </Button>
          )}
          <Button variant="secondary" icon={<Download size={16} />} onClick={downloadPDF} loading={pdfLoading}>
            Descargar PDF
          </Button>
          {isAdmin && (
            <Button variant="secondary" icon={<Upload size={16} />} onClick={() => setImportOpen(true)}>
              Importar Excel
            </Button>
          )}
          {isAdmin && (
            <Button data-guide="inv-new" icon={<Plus size={16} />} onClick={() => { setEditing(null); setModalOpen(true); }}>
              Nuevo artículo
            </Button>
          )}
        </div>
      </div>
      <SectionHelp section="/inventory" />

      <div className="inv-filters">
        <div className="inv-lend-filter" role="group" aria-label="¿Se presta?">
          {LEND_FILTERS.map(f => (
            <button key={f.value} type="button" className={filterLend === f.value ? 'on' : ''} aria-pressed={filterLend === f.value}
              onClick={() => setFilterLend(f.value)}>{f.label}</button>
          ))}
        </div>
        <div className="inv-search-wrap">
          <Search size={16} className="inv-search-icon" />
          <input
            className="form-input inv-search"
            placeholder={scanner ? 'Buscar o escanear (Enter abre el historial de la pieza)' : 'Buscar por nombre, código, marca, serie o ubicación...'}
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => {
              // Lector: si el código es de un artículo, se abre su historial
              if (e.key !== 'Enter' || !scanner) return;
              const hit = items.find(i => codeMatches(search, i.code, i.general_code, i.inventory_number));
              if (hit) { e.preventDefault(); setHistoryItem(hit); setSearch(''); }
            }}
          />
        </div>
        <select className="form-input form-select inv-filter-sel" value={filterCat} onChange={e => setFilterCat(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={sortBy} onChange={e => setSortBy(e.target.value)}>
          <option value="name_asc">Ordenar por: Nombre (Ascendente)</option>
          <option value="name_desc">Ordenar por: Nombre (Descendente)</option>
          <option value="code_asc">Ordenar por: Código (Ascendente)</option>
          <option value="code_desc">Ordenar por: Código (Descendente)</option>
          <option value="qty_asc">Ordenar por: Disp. (Ascendente)</option>
          <option value="qty_desc">Ordenar por: Disp. (Descendente)</option>
          <option value="total_asc">Ordenar por: Total (Ascendente)</option>
          <option value="total_desc">Ordenar por: Total (Descendente)</option>
        </select>
        <label className="flex-gap" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
          <input type="checkbox" className="inv-check" checked={onlyLow} onChange={e => setOnlyLow(e.target.checked)} />
          Stock bajo
        </label>
        <label className="flex-gap" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
          <input type="checkbox" className="inv-check" checked={onlyUnits} onChange={e => setOnlyUnits(e.target.checked)} />
          Con piezas por revisar / dañadas
        </label>
      </div>

      {error && <div className="inv-error">{error}</div>}

      {loading && items.length === 0 ? (
        <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
      ) : sortedItems.length === 0 ? (
        <div className="empty-state"><Package size={48} /><p>No se encontraron artículos</p></div>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input type="checkbox" className="inv-check" checked={allSelected} onChange={toggleAll} title="Seleccionar todos (para etiquetas)" />
                </th>
                <th>Código</th><th>Nombre</th><th>Categoría</th>
                <th>Se presta</th><th>Disponible</th><th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sortedItems.map(item => {
                const low = item.min_stock > 0 && item.available_qty <= item.min_stock;
                const hasUnits = (item.review_qty || 0) + (item.damaged_qty || 0) > 0;
                return (
                  <tr key={item.id}>
                    <td><input type="checkbox" className="inv-check" checked={selected.has(item.id)} onChange={() => toggleSelect(item.id)} /></td>
                    <td><code className="inv-code">{item.code}</code></td>
                    <td>
                      <div className="inv-name">{item.name}</div>
                      {(item.brand || item.model) && <div className="inv-meta">{[item.brand, item.model].filter(Boolean).join(' · ')}</div>}
                      {item.location && <div className="inv-meta"><MapPin size={11} style={{ verticalAlign: '-1px' }} /> {item.location}</div>}
                      {item.condition && item.condition !== 'good' && (
                        <Badge value={conditionOf(item.condition).badge} className="inv-cond">{conditionOf(item.condition).label}</Badge>
                      )}
                    </td>
                    <td><span className="inv-cat">{item.category_name || '—'}</span></td>
                    <td>
                      <button type="button" className={`lend-switch${item.lendable !== false ? ' on' : ''}`} role="switch"
                        aria-checked={item.lendable !== false} disabled={!isAdmin || lendBusy === item.id}
                        title={isAdmin ? '' : 'Solo un administrador puede cambiarlo'}
                        onClick={() => toggleLendable(item)}>
                        <span className="lend-switch-track" />
                        {item.lendable !== false ? 'Sí' : 'No'}
                      </button>
                      {item.lendable !== false && item.visible_to_students === false && <div className="inv-meta">Solo ventanilla</div>}
                    </td>
                    <td>
                      <span className="inv-qty" style={low ? { color: 'var(--color-out-of-service)', fontWeight: 700 } : undefined}
                        title={low ? `Por debajo del mínimo (${item.min_stock})` : undefined}>
                        {item.available_qty}
                      </span>
                      <span className="inv-total"> / {item.total_qty}</span>
                      {(item.loaned_qty > 0 || hasUnits) && (
                        <div className="units-chips">
                          {item.loaned_qty > 0 && <span className="units-chip" style={{ background: 'var(--color-loaned-bg)', color: 'var(--color-loaned)' }}>{item.loaned_qty} prest.</span>}
                          {item.review_qty > 0 && <span className="units-chip units-chip--review">{item.review_qty} revisión</span>}
                          {item.damaged_qty > 0 && <span className="units-chip units-chip--damaged">{item.damaged_qty} {item.damaged_qty === 1 ? 'dañada' : 'dañadas'}</span>}
                        </div>
                      )}
                    </td>
                    <td><Badge value={item.status} /></td>
                    <td>
                        <div className="flex-gap">
                          <button className="inv-action-btn" title="Historial de préstamos" onClick={() => setHistoryItem(item)}>
                            <History size={15} />
                          </button>
                          {isAdmin && <>
                          <button className="inv-action-btn" title="Editar" onClick={() => { setEditing(item); setModalOpen(true); }}>
                            <Edit2 size={15} />
                          </button>
                          {hasUnits && (
                            <button className="inv-action-btn" title="Revisar piezas en revisión / dañadas" onClick={() => setUnitsItem(item)}>
                              <Wrench size={15} />
                            </button>
                          )}
                          <button className="inv-action-btn" title="Cambiar estado"
                            onClick={() => setStatusModal({ id: item.id, name: item.name, current: item.status, newStatus: item.status })}>
                            <ToggleLeft size={15} />
                          </button>
                          <button className="inv-action-btn inv-action-btn--danger" title="Dar de baja"
                            onClick={() => setDeleteModal(item)}>
                            <Trash2 size={15} />
                          </button>
                          </>}
                        </div>
                      </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ItemModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditing(null); }}
        onSaved={handleSaved}
        item={editing}
        categories={categories}
      />

      {unitsItem && (
        <UnitsModal item={unitsItem} onClose={() => setUnitsItem(null)} onSaved={() => { setUnitsItem(null); load(); }} />
      )}

      <ItemHistoryModal item={historyItem} onClose={() => setHistoryItem(null)} />

      {scanner && labelsOpen && <LabelsModal items={labelItems} onClose={() => setLabelsOpen(false)} />}

      {isAdmin && (
        <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onDone={load}
          title="Importar inventario desde Excel" targetLabel="inventario" noun="artículo"
          fields={IMPORT_FIELDS} categories={categories} templateName="plantilla-inventario.csv"
          onImport={inventoryAPI.importRows} onCreateCategory={categoriesAPI.create}
          updateNote="La cantidad no puede quedar por debajo de las piezas que están prestadas." />
      )}

      <Modal open={!!statusModal} onClose={() => setStatusModal(null)} title="Cambiar estado"
        footer={<>
          <Button variant="secondary" onClick={() => setStatusModal(null)}>Cancelar</Button>
          <Button onClick={handleStatusChange} loading={actionLoading}>Guardar</Button>
        </>}>
        {statusModal && (
          <div className="form-group">
            <label className="form-label">Nuevo estado para "{statusModal.name}"</label>
            <select className="form-input form-select"
              value={statusModal.newStatus}
              onChange={e => setStatusModal(s => ({ ...s, newStatus: e.target.value }))}>
              <option value="available">Disponible / según existencias</option>
              <option value="review">Por revisión (bloquea préstamos)</option>
              <option value="out_of_service">Fuera de servicio (bloquea préstamos)</option>
            </select>
            <span className="form-hint">
              "Disponible" deja que el sistema calcule el estado según las unidades libres.
              Para piezas sueltas dañadas usa el botón de la llave inglesa.
            </span>
          </div>
        )}
      </Modal>

      <Modal open={!!deleteModal} onClose={() => setDeleteModal(null)} title="Dar de baja artículo"
        footer={<>
          <Button variant="secondary" onClick={() => setDeleteModal(null)}>Cancelar</Button>
          <Button variant="danger" onClick={handleDelete} loading={actionLoading}>Dar de baja</Button>
        </>}>
        {deleteModal && <p>¿Seguro que deseas dar de baja <strong>"{deleteModal.name}"</strong>? Esta acción es reversible desde la base de datos.</p>}
      </Modal>
    </div>
  );
}
