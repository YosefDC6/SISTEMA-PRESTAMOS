// Guía de Ponchito: panel para elegir sección + recorrido guiado paso a paso.
//   const { openPanel, startTour } = useGuide();
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TOURS } from './tours';
import GuidePanel from './GuidePanel';
import GuideOverlay from './GuideOverlay';

// Guía de Ponchito APAGADA por ahora. Para volver a encenderla: true
// (se muestran el botón "Guía" del Inicio y "Enséñame paso a paso" en las ayudas).
export const GUIDE_ENABLED = false;

const GuideContext = createContext(null);
const DONE_KEY = 'lab.guide.done';
const SEEN_KEY = 'lab.guide.opened';

const readDone = () => { try { return JSON.parse(localStorage.getItem(DONE_KEY) || '[]'); } catch { return []; } };

export function GuideProvider({ children }) {
  if (!GUIDE_ENABLED) return children;
  return <GuideProviderOn>{children}</GuideProviderOn>;
}

function GuideProviderOn({ children }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [panelOpen, setPanelOpen] = useState(false);
  const [tour, setTour] = useState(null); // { key, i }
  const [done, setDone] = useState(readDone);
  const [opened, setOpened] = useState(() => { try { return !!localStorage.getItem(SEEN_KEY); } catch { return true; } });

  const openPanel = useCallback(() => {
    setPanelOpen(true);
    if (!opened) { setOpened(true); try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* nada */ } }
  }, [opened]);

  const startTour = useCallback((key) => {
    const t = TOURS[key];
    if (!t) return;
    setPanelOpen(false);
    const route = t.route || key;
    if (route.startsWith('/') && pathname !== route) navigate(route);
    setTour({ key, i: 0 });
  }, [navigate, pathname]);

  const finish = useCallback((completed) => {
    setTour((t) => {
      if (t && completed) {
        setDone((d) => {
          const next = d.includes(t.key) ? d : [...d, t.key];
          try { localStorage.setItem(DONE_KEY, JSON.stringify(next)); } catch { /* nada */ }
          return next;
        });
      }
      return null;
    });
  }, []);

  // Si el usuario se va a otra sección durante un recorrido, se termina
  useEffect(() => {
    if (!tour) return;
    const route = TOURS[tour.key]?.route || tour.key;
    if (route.startsWith('/') && pathname !== route) setTour(null);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({
    openPanel, startTour, done, unseen: !opened, hasTour: (k) => !!TOURS[k],
  }), [openPanel, startTour, done, opened]);

  return (
    <GuideContext.Provider value={value}>
      {children}
      <GuidePanel open={panelOpen} onClose={() => setPanelOpen(false)} onPick={startTour} done={done} />
      {tour && (
        <GuideOverlay
          tour={TOURS[tour.key]}
          index={tour.i}
          onIndex={(i) => setTour((t) => (t ? { ...t, i } : t))}
          onClose={finish}
        />
      )}
    </GuideContext.Provider>
  );
}

export const useGuide = () => useContext(GuideContext) || {
  openPanel: () => {}, startTour: () => {}, done: [], unseen: false, hasTour: () => false,
};
