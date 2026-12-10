// Gossip beacon (POST /api/hit, src/gossip.js). Sends a page kind, never the page's
// address: request pages (/r/:token) are secret links. The owner's browsers carry
// the compa_uncounted cookie, set from gossip.tamero.app, and send nothing.
const uncounted = () => /(?:^|;\s*)compa_uncounted=1/.test(document.cookie);

function hit(data) {
  if (uncounted()) return;
  try {
    const body = JSON.stringify(data);
    const queued = navigator.sendBeacon && navigator.sendBeacon('/api/hit', new Blob([body], { type: 'application/json' }));
    if (!queued) fetch('/api/hit', { method: 'POST', body, keepalive: true }).catch(() => {});
  } catch {
    /* counting never breaks the page */
  }
}

export function kindOf(path) {
  if (path === '/' || path === '') return 'home';
  if (/^\/s\/demo\/?$/.test(path)) return 'demo';
  if (path.startsWith('/s/')) return 'sale';
  if (path.startsWith('/r/')) return 'request';
  if (path === '/seller/login') return 'signin';
  if (path.startsWith('/seller')) return 'seller';
  if (['/privacy', '/privacidad', '/terms', '/terminos'].includes(path)) return 'legal';
  return 'other';
}

let arrived = false;
let lastKey = '';
// Called on every route change; a repeat of the same path (a re-render) is not a new view.
export function countView(path) {
  if (path === lastKey) return;
  lastKey = path;
  hit({ t: 'view', k: kindOf(path), r: arrived ? '' : document.referrer });
  arrived = true;
}

// An action on the page: piece_opened, shortlist_added, interest_opened, link_shared, pdf_downloaded.
// The demo sale is a showroom, not a real buyer.
export function track(name, detail) {
  if (kindOf(location.pathname) === 'demo') return;
  hit({ t: 'act', k: name, d: detail == null ? null : String(detail).slice(0, 24) });
}

// Core Web Vitals, sent once when the tab is hidden, under the page kind open at that moment.
// INP is approximate: the longest interaction seen.
const v = { lcp: null, cls: 0, inp: null };
let sent = false;
export function watchVitals() {
  if (typeof PerformanceObserver === 'undefined') return;
  const watch = (type, fn, opts = {}) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts });
    } catch {
      /* not supported */
    }
  };
  watch('largest-contentful-paint', (e) => { v.lcp = e.startTime; });
  watch('layout-shift', (e) => { if (!e.hadRecentInput) v.cls += e.value; });
  watch('event', (e) => { if (e.interactionId) v.inp = Math.max(v.inp || 0, e.duration); }, { durationThreshold: 16 });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || sent || v.lcp == null) return;
    sent = true;
    hit({ t: 'vitals', k: kindOf(location.pathname), lcp: Math.round(v.lcp), cls: Math.round(v.cls * 1000) / 1000, inp: v.inp == null ? undefined : Math.round(v.inp) });
  });
}
