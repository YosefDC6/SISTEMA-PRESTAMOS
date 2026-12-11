// Campo para lector de códigos de barras: escanea (o escribe) y Enter.
// Muestra abajo el resultado del último escaneo (verde o rojo).
import { forwardRef, useEffect, useRef, useState } from 'react';
import { ScanBarcode, CheckCircle2, AlertTriangle } from 'lucide-react';
import './ScanBar.css';

const ScanBar = forwardRef(function ScanBar({ placeholder, onScan, flash, autoFocus = true, compact = false }, ref) {
  const [value, setValue] = useState('');
  const box = useRef(null);
  // En ventanas largas (detalle del préstamo) se baja hasta el lector y su resultado
  useEffect(() => { if (compact) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [flash, compact]);
  const submit = (e) => {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    setValue('');
    onScan(v);
  };
  return (
    <div ref={box} className={`scanbar${compact ? ' scanbar--compact' : ''}`}>
      <form className="scanbar-field" onSubmit={submit}>
        <ScanBarcode size={compact ? 18 : 22} />
        <input ref={ref} className="form-input scanbar-input" value={value} onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" enterKeyHint="go" aria-label={placeholder} />
      </form>
      {flash && (
        <div className={`scanbar-flash ${flash.ok ? 'ok' : 'bad'}`} role="status">
          {flash.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />} <span>{flash.text}</span>
        </div>
      )}
    </div>
  );
});
export default ScanBar;
