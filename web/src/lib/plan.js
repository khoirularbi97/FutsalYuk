import { useEffect, useState } from 'react';
import { api } from './api.js';

/* Status paket mitra, disimpan sementara supaya banyak komponen tidak memuat ulang terus. */
let cache = null;
let inflight = null;
const subs = new Set();

export function refreshPlan() {
  inflight = api('/mitra/plan').then((p) => { cache = p; subs.forEach((f) => f(p)); return p; }).catch(() => null).finally(() => { inflight = null; });
  return inflight;
}
export const clearPlan = () => { cache = null; };

/** enabled=false (misal di dasbor admin) tidak memuat apa pun. */
export function usePlan(enabled = true) {
  const [p, setP] = useState(cache);
  useEffect(() => {
    if (!enabled) return undefined;
    subs.add(setP);
    if (!cache && !inflight) refreshPlan();
    else if (inflight) inflight.then((x) => x && setP(x));
    return () => subs.delete(setP);
  }, [enabled]);
  return enabled ? p : null;
}
