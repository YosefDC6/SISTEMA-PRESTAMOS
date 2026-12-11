// Funciones que se prenden desde backend/.env (GET /api/features).
// Hoy: scanner — el lector de códigos de barras (ESCANER=on). Apagado por defecto.
import { useEffect, useState } from 'react';
import client from '../api/client';

let cache = null;
let pending = null;

export function loadFeatures() {
  if (!pending) {
    pending = client.get('/features')
      .then((r) => { cache = { scanner: !!r.data?.scanner }; return cache; })
      .catch(() => { cache = { scanner: false }; return cache; });
  }
  return pending;
}

export function useFeatures() {
  const [f, setF] = useState(cache || { scanner: false });
  useEffect(() => {
    let alive = true;
    if (!cache) loadFeatures().then((x) => alive && setF(x));
    return () => { alive = false; };
  }, []);
  return f;
}
