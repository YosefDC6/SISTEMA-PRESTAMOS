import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { resolveTheme, setThemeChoice } from '../utils/theme';

/** Botón luna/sol para cambiar entre modo claro y oscuro. */
export default function ThemeToggle({ className = '', showLabel = false }) {
  const [theme, setTheme] = useState(resolveTheme());
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme || resolveTheme());
    window.addEventListener('lab:theme', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('lab:theme', sync); window.removeEventListener('storage', sync); };
  }, []);
  const dark = theme === 'dark';
  const label = dark ? 'Modo claro' : 'Modo oscuro';
  return (
    <button type="button" className={`theme-toggle ${className}`} title={label} aria-label={label}
      onClick={() => { const next = dark ? 'light' : 'dark'; setThemeChoice(next); setTheme(next); }}>
      {dark ? <Sun size={16} /> : <Moon size={16} />}
      {showLabel && <span>{label}</span>}
    </button>
  );
}
