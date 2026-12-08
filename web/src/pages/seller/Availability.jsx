import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n.jsx';
import { api, dateLabel, errorText, Icon, Loading, Toast, todayLocal, Toggle, useToast } from '../../lib.jsx';

const PARTS = ['morning', 'afternoon', 'evening'];
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export default function Availability() {
  const { t, lang } = useI18n();
  const today = todayLocal();
  const [slots, setSlots] = useState(null);
  const [sel, setSel] = useState(today);
  const [month, setMonth] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return { y, m: m - 1 };
  });
  const [toast, setToast] = useToast();

  useEffect(() => {
    api('/api/availability').then((r) => {
      const map = {};
      for (const s of r.slots) (map[s.date] ||= []).push(s.part);
      setSlots(map);
    });
  }, []);

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(month.y, month.m, 1));
    const offset = (first.getUTCDay() + 6) % 7; // Monday first
    const days = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
    return [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => iso(month.y, month.m, i + 1))];
  }, [month]);

  if (!slots) return <Loading />;
  const cur = slots[sel] || [];

  async function save(dates, parts) {
    setSlots((s) => {
      const n = { ...s };
      for (const d of dates) n[d] = parts;
      return n;
    });
    try {
      await api('/api/availability', { method: 'PUT', body: { dates, parts } });
    } catch (e) {
      setToast(errorText(t, e));
    }
  }

  const toggle = (p) => save([sel], cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]);
  const repeat = () => {
    const base = new Date(sel + 'T12:00:00Z');
    const dates = [1, 2, 3, 4].map((w) => new Date(base.getTime() + w * 7 * 86400000).toISOString().slice(0, 10));
    save(dates, cur);
    setToast(t('avail.repeated'));
  };
  const monthName = new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(month.y, month.m, 1)));
  const dows = lang === 'es' ? ['L', 'M', 'M', 'J', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const shift = (n) => setMonth(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const upcoming = Object.entries(slots).filter(([d, p]) => d >= today && p.length).sort(([a], [b]) => a.localeCompare(b));

  return (
    <section className="page">
      <p className="muted">{t('avail.intro')}</p>
      <div className="row between">
        <strong className="cap">{monthName}</strong>
        <span className="row">
          <button className="icon-btn" aria-label={t('avail.prev')} onClick={() => shift(-1)}><Icon name="back" /></button>
          <button className="icon-btn" aria-label={t('avail.next')} onClick={() => shift(1)}><Icon name="next" /></button>
        </span>
      </div>
      <div className="cal">
        {dows.map((d, i) => <span key={i} className="cal-dow">{d}</span>)}
        {cells.map((d, i) =>
          d ? (
            <button key={d} className="cal-day" disabled={d < today} aria-pressed={d === sel} data-today={d === today || undefined} onClick={() => setSel(d)}>
              <span>{Number(d.slice(8))}</span>
              <span className="dots">{(slots[d] || []).map((p) => <i key={p} />)}</span>
            </button>
          ) : (
            <span key={`x${i}`} />
          )
        )}
      </div>
      <div className="day-panel">
        <p className="strong cap">{dateLabel(sel, lang, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        {PARTS.map((p) => (
          <div key={p} className="row between line">
            <span>{t(`part.${p}`)} <span className="muted small">{t(`part.${p}.hours`)}</span></span>
            <Toggle checked={cur.includes(p)} onChange={() => toggle(p)} label={t(`part.${p}`)} />
          </div>
        ))}
        <div className="row gap-s wrap">
          <button className="btn small ghost" onClick={repeat} disabled={!cur.length}>{t('avail.repeat')}</button>
          <button className="btn small ghost" onClick={() => save([sel], [])} disabled={!cur.length}>{t('avail.clear')}</button>
        </div>
      </div>
      {upcoming.length > 0 && (
        <div>
          <h2 className="eyebrow">{t('avail.upcoming')}</h2>
          <ul className="list compact">
            {upcoming.map(([d, p]) => (
              <li key={d} className="row between line">
                <span className="cap">{dateLabel(d, lang)}</span>
                <span className="muted small">{PARTS.filter((x) => p.includes(x)).map((x) => t(`part.${x}`)).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Toast text={toast} />
    </section>
  );
}
