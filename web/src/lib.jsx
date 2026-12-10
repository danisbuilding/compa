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
  return <Brand to={to} />;
}
// Tamero's Seal: an italic T in a double hairline ring. Rings follow the store theme (--sand), the T follows the text color.
const SEAL_T = 'M515.9069889336824 1424.293336585164Q564.760849609971 1424.293336585164 632.4413151070476 1413.5865958631039Q700.1217806041241 1402.8798551410437 774.6688191816211 1387.1797493472695Q849.2158577591181 1371.4796435534954 919.2427799627185 1355.5328694656491Q989.2697021663189 1339.5860953778028 1044.4898266792297 1328.8793546557426Q1099.7099511921406 1318.1726139336824 1127.6165901869535 1318.1726139336824Q1164.6027750819921 1318.1726139336824 1185.1091984212399 1330.2326009124517Q1205.6156217604876 1342.292587891221 1212.0154671370983 1366.3325846344233Q1216.8020019680262 1385.7060611993074 1215.2018188610673 1409.1864209026098Q1213.6016357541084 1432.6667806059122 1216.2549349069595 1458.1608333438635Q1221.148238942027 1494.1219352334738 1242.8688842877746 1516.1160286590457Q1264.589529633522 1538.1101220846176 1302.5239860117435 1538.1101220846176Q1335.8716634213924 1538.1101220846176 1358.059016123414 1513.0226839333773Q1380.2463688254356 1487.935245782137 1379.5663509219885 1440.480734065175Q1378.4863086044788 1359.412846699357 1321.4790918081999 1310.0121753141284Q1264.471875011921 1260.6115039288998 1176.2576774209738 1260.6115039288998Q1133.657400727272 1260.6115039288998 1068.3970068469644 1272.604934103787Q1003.1366129666567 1284.5983642786741 927.0895011499524 1302.1385115757585Q851.0423893332481 1319.6786588728428 774.6619685962796 1337.1254655122757Q698.2815478593111 1354.5722721517086 632.3811694383621 1366.5657023265958Q566.4807910174131 1378.559132501483 522.4138557910919 1378.559132501483Q442.6949804574251 1378.559132501483 405.7953263223171 1352.219152033329Q368.89567218720913 1325.879171565175 365.0557486861944 1280.3454231917858Q361.33585610985756 1249.0251399874687 369.6491992101073 1226.2381860464811Q377.9625423103571 1203.4512321054935 387.43584797531366 1182.6575252339244Q396.90915364027023 1161.8638183623552 395.84250324964523 1136.1032861322165Q394.88249185681343 1102.4622233062983 371.2151944935322 1079.3882666006684Q347.54789713025093 1056.3143098950386 308.28019693493843 1056.914285480976Q262.67917154729366 1058.074248045683 236.33188069611788 1097.58138345927Q209.9845898449421 1137.088518872857 217.197762042284 1202.769472643733Q222.27769042551517 1266.4503369033337 257.5180289670825 1316.50456379354Q292.7583675086498 1366.5587906837463 357.7189811170101 1395.4260636344552Q422.6795947253704 1424.293336585164 515.9069889336824 1424.293336585164ZM592.1277132183313 115.22769528627396Q584.9943473339081 89.72101560235023 592.9142399132252 77.03429766744375Q600.8341324925423 64.34757973253727 621.4606966227293 60.66756182909012L709.5530973374844 47.44088377058506Q734.8865364640951 40.66735838353634 732.6466617882252 24.267195627093315Q731.3667334020138 11.906956374645233 721.453276373446 5.953478187322617Q711.5398193448782 0 693.8196744918823 0H238.34722167253494Q222.1336751282215 0 214.49360921233892 6.180087074637413Q206.85354329645634 12.360174149274826 207.1735253930092 22.16036131978035Q207.81348958611488 33.69382485747337 216.4268001317978 39.98061603307724Q225.0401106774807 46.26740720868111 239.2000732421875 49.65416990220547L323.1594742834568 62.32086098194122Q344.75913248956203 65.92083656787872 358.3923681676388 79.89427650719881Q372.0256038457155 93.8677164465189 381.0523307323456 122.45449541509151Q395.34542317688465 169.24021643400192 418.13202311098576 247.41999019682407Q440.91862304508686 325.5997639596462 468.65201741456985 424.03996822983027Q496.38541178405285 522.4801725000143 527.2588598653674 631.6272558420897Q558.132307946682 740.774339184165 588.665747076273 850.5747176110744Q619.199186205864 960.3750960379839 647.0525504648685 1060.5618465319276Q674.9059147238731 1160.7485970258713 697.5058007910848 1241.8815031126142Q720.1056868582964 1323.014409199357 734.2386946678162 1374.213180348277L932.9401123076677 1334.344780281186Q917.0471012443304 1282.4126676619053 893.9539070725441 1201.5398462116718Q870.8607129007578 1120.6670247614384 843.1074137464166 1021.6604101732373Q815.3541145920753 922.6537955850363 785.4940869212151 814.9602677449584Q755.6340592503548 707.2667399048805 726.227347008884 601.1065087765455Q696.8206347674131 494.9462776482105 670.867294922471 399.9528759494424Q644.913955077529 304.95947425067425 624.514052733779 231.16645911335945Q604.114150390029 157.37344397604465 592.1277132183313 115.22769528627396Z';
export function Seal({ size = 26 }) {
  return (
    <svg className="seal" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <circle className="seal-ring" cx="50" cy="50" r="46" fill="none" strokeWidth="2.6" />
      <circle className="seal-ring" cx="50" cy="50" r="39.5" fill="none" strokeWidth="1.2" />
      <path transform="translate(31.427 68.000) scale(0.02341 -0.02341)" d={SEAL_T} fill="currentColor" />
    </svg>
  );
}

export function Brand({ to, className = '' }) {
  const inner = <><Seal />Tamero</>;
  return to ? <Link to={to} className={`wordmark ${className}`}>{inner}</Link> : <span className={`wordmark ${className}`}>{inner}</span>;
}

