// Routing, API calls, formatting and small shared UI pieces.
import { useEffect, useState } from 'react';
import { useI18n } from './i18n.jsx';

// ---- Router
const listeners = new Set();
export function navigate(to, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  listeners.forEach((l) => l());
  window.scrollTo(0, 0);
}
export function useLocation() {
  const [, force] = useState(0);
  useEffect(() => {
    const on = () => force((n) => n + 1);
    listeners.add(on);
    window.addEventListener('popstate', on);
    return () => {
      listeners.delete(on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  return { path: location.pathname, query: new URLSearchParams(location.search) };
}
export function Link({ to, children, ...rest }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

// ---- API
export async function api(path, { method = 'GET', body, raw, headers } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: raw ? headers : body ? { 'Content-Type': 'application/json' } : undefined,
    body: raw || (body ? JSON.stringify(body) : undefined),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) throw Object.assign(new Error(data.error || 'server_error'), { code: data.error || 'server_error', status: res.status });
  return data;
}

// ---- Format
export const mxn = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
export const usd = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' USD';
export function dateLabel(d, lang, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  if (!d) return '';
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', { ...opts, timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
}
export function ago(iso, lang) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', { numeric: 'auto', style: 'short' });
  if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}
export function todayLocal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
}
export function errorText(t, e) {
  const key = `err.${e?.code || 'server_error'}`;
  const s = t(key);
  return s === key ? t('err.server_error') : s;
}

export function phoneLabel(d) {
  const s = String(d || '');
  if (s.startsWith('52') && s.length === 12) return `+52 ${s.slice(2, 4)} ${s.slice(4, 8)} ${s.slice(8)}`;
  if (s.startsWith('1') && s.length === 11) return `+1 ${s.slice(1, 4)} ${s.slice(4, 7)} ${s.slice(7)}`;
  return '+' + s;
}

// ---- Icons (stroke, currentColor)
const P = {
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  back: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5L20 7',
  plus: 'M12 5v14M5 12h14',
  chat: 'M4 20l1.4-4.2A8 8 0 1 1 8.6 19z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  down: 'M6 9l6 6 6-6',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4z',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z',
  card: 'M3 6h18v12H3zM3 10h18',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
};
export function Icon({ name, size = 18, fill = 'none', stroke = 1.6, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d={P[name]} />
      {name === 'camera' && <circle cx="12" cy="13" r="3.5" />}
      {name === 'eye' && <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}

// ---- Shared UI
export function LangSwitch({ onChange }) {
  const { lang, setLang } = useI18n();
  const set = (l) => {
    setLang(l);
    onChange?.(l);
  };
  return (
    <div className="lang" role="group" aria-label="Language / Idioma">
      <button type="button" aria-pressed={lang === 'en'} onClick={() => set('en')}>EN</button>
      <button type="button" aria-pressed={lang === 'es'} onClick={() => set('es')}>ES</button>
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="toggle" onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Sheet({ open, onClose, children, label }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={label}>
      <div className="sheet-scrim" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-handle" />
        {children}
      </div>
    </div>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <div className="loading" aria-live="polite">{t('loading')}</div>;
}

export function Toast({ text }) {
  if (!text) return null;
  return <div className="toast" role="status">{text}</div>;
}

export function useToast() {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(() => setText(''), 2600);
    return () => clearTimeout(id);
  }, [text]);
  return [text, setText];
}

export async function copyText(s) {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    return false;
  }
}

export function Wordmark({ to = '/' }) {
  return <Link to={to} className="wordmark">Tamero</Link>;
}
