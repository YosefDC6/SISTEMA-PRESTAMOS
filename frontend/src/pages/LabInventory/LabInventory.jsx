import { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Edit2, Trash2, Upload, Download, Warehouse, Boxes, AlertTriangle, Archive, EyeOff, PackagePlus } from 'lucide-react';
import { assetsAPI } from '../../api/assets';
import { categoriesAPI } from '../../api/categories';
import { useAuth } from '../../context/AuthContext';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import ImportModal from '../../components/ImportModal';
import AssetModal from './AssetModal';
import ToLoanModal from './ToLoanModal';
import { CONDITIONS, conditionOf } from './conditions';
import '../Inventory/Inventory.css';
import './LabInventory.css';

import SectionHelp from '../../components/ui/SectionHelp';
const IMPORT_FIELDS = [
  { key: 'code', label: 'Código', aliases: ['clave', 'id', 'codigo interno'], hint: 'Vacío = código automático (LAB-###)' },
  { key: 'name', label: 'Nombre', required: true, aliases: ['articulo', 'equipo', 'descripcion', 'bien', 'producto', 'material'], example: 'Switch Cisco Catalyst 2960' },
  { key: 'category_id', label: 'Categoría', type: 'category', aliases: ['categoria', 'tipo', 'clasificacion', 'grupo'] },
  { key: 'brand', label: 'Marca', aliases: ['fabricante'], example: 'Cisco' },
  { key: 'model', label: 'Modelo', aliases: ['no parte', 'numero de parte'], example: 'WS-C2960-24TT-L' },
  { key: 'serial_number', label: 'Número de serie', aliases: ['serie', 'no serie', 'num serie', 'serial', 's n', 'sn'], example: 'FOC1234X0AB' },
  { key: 'inventory_number', label: 'No. de inventario', aliases: ['numero de inventario', 'inventario', 'no inventario', 'folio', 'activo fijo'], example: '' },
  { key: 'quantity', label: 'Cantidad', type: 'number', aliases: ['cant', 'piezas', 'unidades', 'existencia', 'total'], example: '1', hint: 'Vacío = 1' },
  { key: 'location', label: 'Ubicación', aliases: ['lugar', 'area', 'rack', 'gabinete', 'ubicacion fisica'], example: 'Rack 1' },
  { key: 'condition', label: 'Estado', aliases: ['condicion', 'estado fisico', 'status'], example: 'Bueno', hint: 'Bueno, Regular, Dañado o De baja' },
  { key: 'responsible', label: 'Responsable', aliases: ['resguardo', 'resguardante', 'encargado'], example: '' },
  { key: 'acquired_at', label: 'Fecha de adquisición', type: 'date', aliases: ['fecha', 'fecha alta', 'fecha de compra', 'adquisicion'], example: '2024-01-15', hint: 'AAAA-MM-DD o DD/MM/AAAA' },
  { key: 'observations', label: 'Observaciones', aliases: ['notas', 'comentarios', 'nota'], example: '' },
  { key: 'loan_qty', label: 'Unidades para préstamo', type: 'number', aliases: ['prestamo', 'para prestamo', 'prestables', 'unidades prestamo', 'cantidad prestamo', 'se presta'], example: '2', hint: 'Cuántas piezas se prestan a alumnos. Vacío = ninguna' },
];

export default function LabInventory() {
  const { isAdmin } = useAuth();
  const [assets, setAssets] = useState([]);
  const [summary, setSummary] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterCond, setFilterCond] = useState('');
  const [filterLoc, setFilterLoc] = useState('');
  const [modal, setModal] = useState({ open: false, asset: null });
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [toLoan, setToLoan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const params = { search, category: filterCat, condition: filterCond, location: filterLoc };

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([assetsAPI.list(params), assetsAPI.summary(), categoriesAPI.list()])
      .then(([a, s, c]) => { setAssets(a); setSummary(s); setCategories(c); setError(''); })
      .catch((e) => setError(e?.error || 'No se pudo cargar el inventario general.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filterCat, filterCond, filterLoc]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const handleDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try { await assetsAPI.delete(deleting.id); load(); }
    catch (e) { setError(e?.error || 'No se pudo eliminar.'); }
    finally { setBusy(false); setDeleting(null); }
  };

  const exportCsv = async () => {
    setExporting(true);
    try { await assetsAPI.exportCsv(params); }
    catch { setError('No se pudo exportar.'); }
    finally { setExporting(false); }
  };

  const stats = [
    { icon: Boxes, label: 'Registros', value: summary?.records ?? '—', cls: 'blue' },
    { icon: Warehouse, label: 'Unidades', value: summary?.units ?? '—', cls: 'green' },
    { icon: AlertTriangle, label: 'Dañados', value: summary?.damaged ?? '—', cls: 'red' },
    { icon: Archive, label: 'De baja', value: summary?.retired ?? '—', cls: 'gray' },
  ];

  return (
    <div className="animate-fade-in">
      <div className="flex-between" style={{ marginBottom: 20 }}>
        <div className="page-head-text">
          <h1 className="page-title">Inventario general</h1>
          <p className="page-subtitle lab-private-note">
            <EyeOff size={14} /> Todo lo que hay en el laboratorio. Solo lo ve el personal; no aparece en el catálogo de estudiantes.
          </p>
        </div>
        <div className="flex-gap" style={{ flexWrap: 'wrap' }}>
          <Button variant="secondary" data-guide="lab-export" icon={<Download size={16} />} onClick={exportCsv} loading={exporting}>Descargar para Excel</Button>
          {isAdmin && <Button variant="secondary" data-guide="lab-import" icon={<Upload size={16} />} onClick={() => setImportOpen(true)}>Importar CSV / Excel</Button>}
          {isAdmin && <Button icon={<Plus size={16} />} onClick={() => setModal({ open: true, asset: null })}>Nuevo registro</Button>}
        </div>
      </div>
      <SectionHelp section="/lab-inventory" />

      <div className="lab-stats">
        {stats.map(({ icon: Icon, label, value, cls }) => (
          <div key={label} className={`lab-stat lab-stat--${cls}`}>
            <div className="lab-stat-icon"><Icon size={20} /></div>
            <div className="lab-stat-text">
              <span className="lab-stat-value">{value}</span>
              <span className="lab-stat-label">{label}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="inv-filters">
        <div className="inv-search-wrap">
          <Search size={16} className="inv-search-icon" />
          <input className="form-input inv-search" placeholder="Buscar por nombre, código, serie, marca…"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="form-input form-select inv-filter-sel" value={filterCat} onChange={(e) => setFilterCat(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={filterCond} onChange={(e) => setFilterCond(e.target.value)}>
          <option value="">Todos los estados</option>
          {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select className="form-input form-select inv-filter-sel" value={filterLoc} onChange={(e) => setFilterLoc(e.target.value)}>
          <option value="">Todas las ubicaciones</option>
          {(summary?.locations || []).map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      </div>

      {error && <div className="inv-error">{error}</div>}

      {loading && assets.length === 0 ? (
        <div className="flex-center" style={{ padding: 60 }}><span className="spinner spinner-lg" /></div>
      ) : assets.length === 0 ? (
        <div className="empty-state">
          <Warehouse size={48} />
          <p>{search || filterCat || filterCond || filterLoc ? 'No hay registros con esos filtros' : 'El inventario general está vacío. Agrega registros o importa un archivo de Excel.'}</p>
        </div>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table lab-table">
            <thead>
              <tr>
                <th>Código</th><th>Nombre</th><th>Categoría</th><th>Marca / Modelo</th>
                <th>No. serie / inventario</th><th>Cant.</th><th>Ubicación</th><th>Estado</th>
                {isAdmin && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => {
                const cond = conditionOf(a.condition);
                return (
                  <tr key={a.id}>
                    <td><code className="inv-code">{a.code}</code></td>
                    <td>
                      <div className="inv-name">{a.name}</div>
                      {a.loan_item_code && (
                        <span className="lab-loan-link" title="Unidades habilitadas en el inventario de préstamos">
                          En préstamos: {a.loan_item_code} · {a.loan_item_qty} u.
                        </span>
                      )}
                      {a.responsible && <div className="inv-desc">Resguardo: {a.responsible}</div>}
                      {a.observations && <div className="inv-desc">{a.observations}</div>}
                    </td>
                    <td><span className="inv-cat">{a.category_name || '—'}</span></td>
                    <td>{[a.brand, a.model].filter(Boolean).join(' · ') || '—'}</td>
                    <td>
                      {a.serial_number && <div>S/N: {a.serial_number}</div>}
                      {a.inventory_number && <div className="inv-desc">Inv: {a.inventory_number}</div>}
                      {!a.serial_number && !a.inventory_number && '—'}
                    </td>
                    <td>{a.quantity}</td>
                    <td>{a.location || '—'}</td>
                    <td><Badge value={cond.badge}>{cond.label}</Badge></td>
                    {isAdmin && (
                      <td>
                        <div className="flex-gap">
                          <button className="inv-action-btn" title="Editar" onClick={() => setModal({ open: true, asset: a })}><Edit2 size={15} /></button>
                          {a.condition !== 'retired' && (
                            <button className="inv-action-btn" title="Habilitar para préstamo" onClick={() => setToLoan(a)}><PackagePlus size={15} /></button>
                          )}
                          <button className="inv-action-btn inv-action-btn--danger" title="Eliminar" onClick={() => setDeleting(a)}><Trash2 size={15} /></button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <AssetModal
        open={modal.open}
        asset={modal.asset}
        categories={categories}
        locations={summary?.locations || []}
        onClose={() => setModal({ open: false, asset: null })}
        onSaved={() => { setModal({ open: false, asset: null }); load(); }}
      />

      {isAdmin && (
        <ImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onDone={load}
          title="Importar al inventario general"
          targetLabel="inventario general del laboratorio"
          fields={IMPORT_FIELDS}
          categories={categories}
          onImport={assetsAPI.importRows}
          templateName="plantilla_inventario_general.csv"
          noun="registro"
          updateNote="Si un registro ya tiene piezas en préstamos, no puede quedar con menos piezas que esas (ni de baja); esa fila no se importa y te dirá por qué."
        />
      )}

      <ToLoanModal asset={toLoan} categories={categories} onClose={() => setToLoan(null)} onDone={load} />

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Eliminar registro" size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => setDeleting(null)}>Cancelar</Button>
          <Button variant="danger" onClick={handleDelete} loading={busy}>Eliminar</Button>
        </>}>
        <p className="text-wrap">¿Eliminar <strong>{deleting?.name}</strong> ({deleting?.code}) del inventario general?</p>
      </Modal>
    </div>
  );
}
