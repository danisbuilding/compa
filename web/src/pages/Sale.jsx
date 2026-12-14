import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n, useDefaultLang, pick } from '../i18n.jsx';
import { useTheme } from '../themes.js';
import { api, dateLabel, errorText, Field, Icon, LangSwitch, Loading, mxn, Sheet, usd, Brand } from '../lib.jsx';
import { Footer } from './Home.jsx';
import { useMoney } from '../money.jsx';
import { track } from '../gossip.js';

const catLabel = (t, c) => (c && t(`cat.${c}`) !== `cat.${c}` ? t(`cat.${c}`) : c);
const roomLabel = (t, r) => (r && t(`room.${r}`) !== `room.${r}` ? t(`room.${r}`) : r);

function useShortlist(slug) {
  const key = `compa.sl.${slug}`;
  const [ids, setIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch {}
  }, [ids]);
  const toggle = (id) => {
    if (!ids.includes(id)) track('shortlist_added');
    setIds((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  };
  const add = (id) => {
    if (!ids.includes(id)) track('shortlist_added');
    setIds((xs) => (xs.includes(id) ? xs : [...xs, id]));
  };
  return { ids, toggle, add, clear: () => setIds([]), remove: (id) => setIds((xs) => xs.filter((x) => x !== id)) };
}

export default function Sale({ slug }) {
  const { t, lang } = useI18n();
  const { local, mxnToo } = useMoney();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [idx, setIdx] = useState(0);
  const [pi, setPi] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [sheet, setSheet] = useState(false);
  const sl = useShortlist(slug);
  const topRef = useRef();
  const railsRef = useRef();
  const swipe = useRef(null);

  useEffect(() => {
    api(`/api/s/${slug}`).then(setD).catch((e) => setError(e.code));
  }, [slug]);
  // ?item=<id> opens the story on that piece (used by the homepage's example window).
  useEffect(() => {
    if (!d) return;
    const want = new URLSearchParams(location.search).get('item');
    const i = want ? stories.findIndex((x) => x.id === want) : -1;
    if (i > 0) setIdx(i);
  }, [d]);
  useDefaultLang(d?.sale.default_lang);
  useTheme(d?.sale.theme);

  const stories = useMemo(() => (d ? d.items.filter((i) => i.status !== 'sold') : []), [d]);
  useEffect(() => {
    if (!d) return;
    const known = new Set(stories.map((i) => i.id));
    sl.ids.filter((id) => !known.has(id)).forEach(sl.remove);
  }, [d]);

  // Load the current piece's other photos ahead of a swipe.
  useEffect(() => {
    for (const p of stories[idx]?.photos.slice(1) || []) new Image().src = p.url;
  }, [stories, idx]);

  if (error) return <SaleMessage code={error} />;
  if (!d) return <Loading />;

  const item = stories[Math.min(idx, stories.length - 1)];
  const go = (n) => {
    setIdx((i) => Math.max(0, Math.min(stories.length - 1, i + n)));
    setPi(0);
    setExpanded(false);
  };
  const openItem = (id) => {
    track('piece_opened');
    const i = stories.findIndex((x) => x.id === id);
    if (i >= 0) {
      setIdx(i);
      setPi(0);
      setExpanded(false);
      topRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };
  const title = pick(d.sale, 'title', lang);
  const listed = d.items.filter((i) => sl.ids.includes(i.id));
  const total = listed.reduce((s, i) => s + i.price_mxn, 0);

  // Rails: by room, then the rest.
  const groups = {};
  // Pieces with no room or "Other" go in the last rail.
  for (const it of d.items) (groups[it.room && it.room !== 'other' ? it.room : '_'] ||= []).push(it);
  const rails = Object.entries(groups).sort(([a], [b]) => (a === '_') - (b === '_'));
  const cats = [...new Set(stories.map((i) => i.category).filter(Boolean))].sort((a, b) => (a === 'other') - (b === 'other'));

  return (
    <main className="sale">
      {d.preview && <p className="preview-bar">{t('sale.preview')}</p>}
      {d.demo && window.self === window.top && <p className="preview-bar demo">{t('sale.demo')}</p>}
      <div ref={topRef} />
      {item ? (
        <section className="story" aria-label={t('sale.stories')}>
          <div
            className="story-media"
            onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
            onTouchEnd={(e) => {
              const s = swipe.current;
              swipe.current = null;
              if (!s) return;
              const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
              if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
              // Swipe moves through this piece's photos, then on to the next or previous piece.
              if (dx < 0) pi < item.photos.length - 1 ? setPi(pi + 1) : idx < stories.length - 1 && go(1);
              else pi > 0 ? setPi(pi - 1) : idx > 0 && go(-1);
            }}
          >
            <div className="bars" aria-hidden="true">
              {stories.map((s, i) => <span key={s.id} className={i < idx ? 'done' : i === idx ? 'now' : ''} />)}
            </div>
            <div className="story-top">
              <span className="avatar">{(d.seller.name || 'C').slice(0, 2).toUpperCase()}</span>
              <span className="story-who">
                <strong>{title}</strong>
                <span>{[catLabel(t, item.category), t('sale.nOfM', { n: idx + 1, m: stories.length })].filter(Boolean).join(' · ')}</span>
              </span>
              <LangSwitch />
              <button className="icon-btn" aria-label={t('sale.browseAll')} onClick={() => railsRef.current?.scrollIntoView({ behavior: 'smooth' })}><Icon name="grid" /></button>
            </div>
            {item.photos.length ? (
              <img src={item.photos[Math.min(pi, item.photos.length - 1)].url} alt={pick(item, 'title', lang)} className="story-img" />
            ) : (
              <div className="story-img empty-photo">{pick(item, 'title', lang)}</div>
            )}
            {item.photos.length > 1 && (
              <div className="photo-dots">
                {item.photos.map((p, i) => <button key={p.id} aria-label={t('sale.photoN', { n: i + 1 })} aria-pressed={i === pi} onClick={() => setPi(i)} />)}
              </div>
            )}
            <button className="tap prev" aria-label={t('sale.prev')} onClick={() => (pi > 0 ? setPi(pi - 1) : go(-1))} disabled={idx === 0 && pi === 0} />
            <button className="tap next" aria-label={t('sale.next')} onClick={() => (pi < item.photos.length - 1 ? setPi(pi + 1) : go(1))} disabled={idx === stories.length - 1 && pi >= item.photos.length - 1} />
          </div>
          <div className="story-card">
            <div className="row between top">
              <h1 className="story-title">{pick(item, 'title', lang)}</h1>
              <p className="story-price">{local(item.price_mxn)}{mxnToo(item.price_mxn) && <span className="story-mxn">{mxnToo(item.price_mxn)}</span>}</p>
            </div>
            {pick(item, 'desc', lang) && (
              <p className={`story-desc ${expanded ? 'open' : ''}`} onClick={() => setExpanded(!expanded)}>{pick(item, 'desc', lang)}</p>
            )}
            <div className="row gap-s">
              <button className="btn grow" onClick={() => { sl.add(item.id); track('interest_opened'); setSheet(true); }}>{t('sale.interested')}</button>
              <button className={`round ${sl.ids.includes(item.id) ? 'on' : ''}`} aria-pressed={sl.ids.includes(item.id)} aria-label={t('sale.save')} onClick={() => sl.toggle(item.id)}>
                <Icon name="heart" size={20} fill={sl.ids.includes(item.id) ? 'currentColor' : 'none'} />
              </button>
            </div>
            <button className="scroll-hint" onClick={() => railsRef.current?.scrollIntoView({ behavior: 'smooth' })}>
              {d.items.length === 1 ? t('sale.allPieces1') : t('sale.allPieces', { n: d.items.length })}<Icon name="down" size={14} />
            </button>
          </div>
        </section>
      ) : (
        <section className="story empty-story"><p className="h2">{d.preview ? t('sale.emptyPreview') : t('sale.allSold')}</p></section>
      )}

      <section ref={railsRef} className="rails">
        {cats.length > 1 && (
          <div className="highlights">
            {cats.map((c) => {
              const first = stories.find((i) => i.category === c);
              return (
                <button key={c} className="hl" onClick={() => openItem(first.id)}>
                  <span className="hl-ring">{first.photos[0] ? <img src={first.photos[0].url} alt="" /> : null}</span>
                  <span>{catLabel(t, c)}</span>
                </button>
              );
            })}
          </div>
        )}
        {rails.map(([room, its], ri) => (
          <div key={room} className="rail">
            <h2 className="rail-title">{room === '_' ? (rails.length > 1 ? t('sale.more') : t('sale.everything')) : roomLabel(t, room)}</h2>
            <div className={`rail-row size-${ri % 3}`}>
              {its.map((i) => (
                <button key={i.id} className={`rail-card ${i.status === 'sold' ? 'sold' : ''}`} onClick={() => i.status !== 'sold' && openItem(i.id)} disabled={i.status === 'sold'}>
                  <span className="rail-img">
                    {i.photos[0] ? <img src={i.photos[0].url} alt="" loading="lazy" /> : null}
                    {i.status === 'sold' && <span className="chip on-photo dark">{t('status.sold')}</span>}
                    {sl.ids.includes(i.id) && <span className="heart-badge"><Icon name="heart" size={14} fill="currentColor" /></span>}
                  </span>
                  <span className="rail-name">{pick(i, 'title', lang)}</span>
                  <span className="rail-price">{i.status === 'sold' ? t('status.sold') : local(i.price_mxn)}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <Footer />
      </section>

      {listed.length > 0 && !sheet && (
        <button className="pill-bar" onClick={() => { track('interest_opened'); setSheet(true); }}>
          <span>{t('sale.shortlistN', { n: listed.length })}</span>
          <strong>{local(total)}</strong>
          <span className="row">{t('sale.review')}<Icon name="next" size={14} /></span>
        </button>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} label={t('flow.label')}>
        <InterestFlow d={d} slug={slug} listed={listed} sl={sl} onClose={() => setSheet(false)} />
      </Sheet>
    </main>
  );
}

function SaleMessage({ code }) {
  const { t } = useI18n();
  return (
    <main className="narrow">
      <header className="bar"><Brand /><LangSwitch /></header>
      <section className="card-pad">
        <h1 className="h1">{t(code === 'closed' ? 'sale.closed' : code === 'paused' ? 'sale.paused' : 'sale.notFound')}</h1>
        <p className="muted">{t(code === 'paused' ? 'sale.pausedBody' : 'sale.notFoundBody')}</p>
      </section>
    </main>
  );
}

const PARTS = ['morning', 'afternoon', 'evening'];
const BUYER_KEY = 'compa.buyer';

function InterestFlow({ d, slug, listed, sl, onClose }) {
  const { t, lang } = useI18n();
  const { local, approx } = useMoney();
  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(BUYER_KEY)) || {}; } catch { return {}; }
  })();
  const [step, setStep] = useState('list');
  const [f, setF] = useState({
    name: saved.name || '', phone: saved.phone || '', email: saved.email || '', fulfilment: 'pickup',
    date: '', part: '', other: false, other_time: '', street: '', colonia: '', cp: '', method: '', website: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  const byDate = {};
  for (const s of d.slots) (byDate[s.date] ||= []).push(s.part);
  const dates = Object.keys(byDate).sort();
  const subtotal = listed.reduce((s, i) => s + i.price_mxn, 0);
  const steps = ['details', 'when', ...(d.methods.length ? ['pay'] : [])];
  const at = steps.indexOf(step);

  function next() {
    setError('');
    if (step === 'list') return setStep('details');
    if (step === 'details') {
      if (!f.name.trim()) return setError(t('err.name_required'));
      if (!f.phone.trim() && !f.email.trim()) return setError(t('err.contact_required'));
      return setStep('when');
    }
    if (step === 'when') {
      if (f.fulfilment !== 'delivery' && !(f.date && f.part) && !f.other_time.trim()) return setError(t('err.time_required'));
      if (f.fulfilment === 'delivery' && (!f.street.trim() || !f.colonia.trim())) return setError(t('err.address_required'));
      return d.methods.length ? setStep('pay') : submit();
    }
    if (step === 'pay') return submit();
  }
  function back() {
    setError('');
    setStep(step === 'pay' ? 'when' : step === 'when' ? 'details' : 'list');
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify({ name: f.name, phone: f.phone, email: f.email }));
    } catch {}
    try {
      const usePart = f.fulfilment !== 'delivery' && f.date && f.part && !f.other;
      const r = await api(`/api/s/${slug}/inquiries`, {
        method: 'POST',
        body: {
          name: f.name, phone: f.phone, email: f.email, lang, item_ids: listed.map((i) => i.id), fulfilment: f.fulfilment,
          slot_date: usePart ? f.date : null, slot_part: usePart ? f.part : null, other_time: usePart ? null : f.other_time,
          address: { street: f.street, colonia: f.colonia, cp: f.cp }, preferred_method: f.method || null, website: f.website,
        },
      });
      sl.clear();
      setDone(r);
    } catch (e) {
      setError(errorText(t, e));
    }
    setBusy(false);
  }

  if (done) {
    return (
      <div className="flow">
        <span className="done-mark"><Icon name="check" size={22} stroke={2.2} /></span>
        <h2 className="h1">{t('flow.doneTitle', { name: d.seller.name || '' })}</h2>
        <p className="muted">{done.demo ? t('flow.demoDone') : t('flow.doneBody')}</p>
        {done.contactLink && (
          <a className="btn wide" href={done.contactLink} target="_blank" rel="noreferrer">
            <Icon name={done.channel === 'email' ? 'mail' : 'chat'} size={18} />
            {done.channel === 'email' ? t('flow.openEmail') : t('flow.openWa')}
          </a>
        )}
        <a className="btn wide ghost" href={done.requestUrl}>{t('flow.seeRequest')}</a>
        <p className="muted small center">{t('flow.requestHint')}</p>
      </div>
    );
  }

  return (
    <div className="flow">
      {step !== 'list' && (
        <div className="flow-head">
          <button className="icon-btn" aria-label={t('back')} onClick={back}><Icon name="back" /></button>
          <div className="bars thin" aria-hidden="true">{steps.map((s, i) => <span key={s} className={i <= at ? 'done' : ''} />)}</div>
          <button className="icon-btn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </div>
      )}

      {step === 'list' && (
        <>
          <div className="row between baseline">
            <h2 className="h1">{t('flow.shortlist')}</h2>
            <button className="icon-btn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
          </div>
          {listed.length === 0 ? (
            <p className="muted">{t('flow.emptyList')}</p>
          ) : (
            <ul className="list">
              {listed.map((i) => (
                <li key={i.id} className="piece-row">
                  {i.photos[0] && <img src={i.photos[0].url} alt="" className="thumb" />}
                  <span className="piece-text">
                    <span className="piece-title">{pick(i, 'title', lang)}</span>
                    <span className="muted small">{local(i.price_mxn)}</span>
                  </span>
                  <button className="icon-btn" aria-label={t('flow.remove')} onClick={() => sl.remove(i.id)}><Icon name="close" size={16} /></button>
                </li>
              ))}
              <li className="row between total"><span>{t('flow.total')}</span><span className="amount"><strong>{mxn(subtotal)} MXN</strong>{approx(subtotal) && <span className="muted small">{approx(subtotal)}</span>}</span></li>
            </ul>
          )}
          <p className="muted small">{t('flow.next')}</p>
        </>
      )}

      {step === 'details' && (
        <>
          <h2 className="h1">{t('flow.whoTitle')}</h2>
          <Field label={t('flow.name')}><input value={f.name} onChange={set('name')} autoComplete="name" maxLength={80} /></Field>
          <Field label={t('flow.phone')}><input value={f.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="+52 55 1234 5678" /></Field>
          <Field label={t('flow.email')}><input value={f.email} onChange={set('email')} type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" /></Field>
          <p className="muted small">{t('flow.oneEnough')}</p>
          <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" />
          <h3 className="h2">{t('flow.howTitle')}</h3>
          <div className="options">
            <button type="button" className="option" aria-pressed={f.fulfilment === 'pickup'} onClick={() => setF({ ...f, fulfilment: 'pickup' })}>
              <strong>{t('flow.pickup')}</strong>
              <span>{d.sale.pickup_area ? t('flow.pickupIn', { area: d.sale.pickup_area }) : t('flow.pickupHint')}</span>
            </button>
            {d.sale.delivery_enabled && (
              <button type="button" className="option" aria-pressed={f.fulfilment === 'delivery'} onClick={() => setF({ ...f, fulfilment: 'delivery' })}>
                <strong>{t('flow.delivery')}</strong>
                <span>{t('flow.deliveryHint', { name: d.seller.name || '' })}</span>
              </button>
            )}
            {d.sale.own_delivery_enabled && (
              <button type="button" className="option" aria-pressed={f.fulfilment === 'own'} onClick={() => setF({ ...f, fulfilment: 'own' })}>
                <strong>{t('flow.own')}</strong>
                <span>{d.sale.pickup_area ? t('flow.ownIn', { area: d.sale.pickup_area }) : t('flow.ownHint')}</span>
              </button>
            )}
          </div>
        </>
      )}

      {step === 'when' && f.fulfilment !== 'delivery' && (
        <>
          <h2 className="h1">{f.fulfilment === 'own' ? t('flow.whenOwnTitle') : t('flow.whenTitle')}</h2>
          {dates.length > 0 && !f.other && (
            <>
              <div className="days">
                {dates.map((dt) => (
                  <button key={dt} type="button" className="day" aria-pressed={f.date === dt} onClick={() => setF({ ...f, date: dt, part: byDate[dt].length === 1 ? byDate[dt][0] : '' })}>
                    <span>{dateLabel(dt, lang, { weekday: 'short' })}</span>
                    <strong>{Number(dt.slice(8))}</strong>
                    <span>{dateLabel(dt, lang, { month: 'short' })}</span>
                  </button>
                ))}
              </div>
              {f.date && (
                <div className="options">
                  {PARTS.map((p) => {
                    const ok = byDate[f.date].includes(p);
                    return (
                      <button key={p} type="button" className="option row between" disabled={!ok} aria-pressed={f.part === p} onClick={() => setF({ ...f, part: p })}>
                        <span><strong>{t(`part.${p}`)}</strong> <span>{t(`part.${p}.hours`)}</span></span>
                        {!ok && <span className="small">{t('flow.notFree', { name: d.seller.name || '' })}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {(f.other || dates.length === 0) ? (
            <Field label={dates.length ? t('flow.suggestLabel') : t('flow.suggestNoSlots')}>
              <textarea rows={2} value={f.other_time} onChange={set('other_time')} placeholder={t('flow.suggestPh')} maxLength={200} />
            </Field>
          ) : null}
          {dates.length > 0 && (
            <button className="link" onClick={() => setF({ ...f, other: !f.other })}>{f.other ? t('flow.pickSlot') : t('flow.noneWork')}</button>
          )}
        </>
      )}

      {step === 'when' && f.fulfilment === 'delivery' && (
        <>
          <h2 className="h1">{t('flow.whereTitle')}</h2>
          <Field label={t('flow.street')}><input value={f.street} onChange={set('street')} autoComplete="street-address" maxLength={120} /></Field>
          <div className="row gap">
            <Field label={t('flow.colonia')}><input value={f.colonia} onChange={set('colonia')} maxLength={80} /></Field>
            <Field label={t('flow.cp')}><input value={f.cp} onChange={set('cp')} inputMode="numeric" autoComplete="postal-code" maxLength={10} /></Field>
          </div>
          <div className="sum">
            <div className="row between"><span>{t('flow.subtotal')}</span><span>{mxn(subtotal)}</span></div>
            <div className="row between"><span>{t('flow.deliveryFee')}</span><span className="muted">{t('flow.feeLater', { name: d.seller.name || '' })}</span></div>
          </div>
        </>
      )}

      {step === 'pay' && (
        <>
          <h2 className="h1">{t('flow.payTitle')}</h2>
          <p className="muted small">{t('flow.payHint', { name: d.seller.name || '' })}</p>
          <div className="options">
            {d.methods.map((m) => (
              <button key={m} type="button" className="option" aria-pressed={f.method === m} onClick={() => setF({ ...f, method: m })}>
                <strong>{t(`method.${m}`)}</strong>
                <span>
                  {m === 'cash' ? t('flow.cashHint') : m === 'card' ? t('flow.cardHint') : t('flow.laterHint')}
                  {d.usdMethods.includes(m) && d.fx ? ` · ≈ ${usd(subtotal * d.fx)}${f.fulfilment === 'delivery' ? ` + ${t('flow.deliveryFee').toLowerCase()}` : ''}` : ''}
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {(step !== 'list' || listed.length > 0) && (
        <button className="btn wide" disabled={busy} onClick={next}>
          {busy ? t('sending') : step === 'list' ? t('flow.interested') : (step === 'pay' || (step === 'when' && !d.methods.length)) ? t('flow.send') : t('continue')}
        </button>
      )}
      {step === 'pay' && <p className="muted small center">{t('flow.nothingPaid')}</p>}
      {step === 'details' && <p className="muted small center"><a href="/privacidad" target="_blank" rel="noreferrer">{t('footer.privacy')}</a></p>}
    </div>
  );
}
