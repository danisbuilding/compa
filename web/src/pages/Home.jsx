import { useEffect, useRef, useState } from 'react';
import { useI18n, useStartLang } from '../i18n.jsx';
import { ago, api, Icon, LangSwitch, Link, navigate, Toast, Toggle, useToast } from '../lib.jsx';
import { SignInWindow } from './SignIn.jsx';
import { useMoney } from '../money.jsx';

// Photos: Unsplash (free to use). Prices are in MXN and shown in the visitor's currency.
const u = (id, w) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const HERO = [
  { id: '1795640010496-c8c895835118' },
  { id: '1775029676739-86443af4010d' },
  { id: '1772442364499-52f96e8fc4d4' },
  { id: '1691036561573-4b76998b60de' },
];
const PIECES = [
  { id: '1579656381229-15bdb188da49', name: 'home.chair', mxn: 3000, demo: 'd1' },
  { id: '1717416697617-35e85462f812', name: 'home.table', mxn: 3300, demo: 'd2' },
  { id: '1759647020559-2f91a4290ae4', name: 'home.lamp', mxn: 1700, demo: 'd4' },
  { id: '1643569556871-91ec60671ed7', name: 'home.vase', mxn: 800, demo: 'd5' },
  { id: '1564444247765-a377a8bfd0b8', name: 'home.rug', mxn: 4000, demo: 'd9' },
];
const EVERY = 6000;

function useRotation(n) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => { if (!document.hidden) setI((x) => (x + 1) % n); }, EVERY);
    return () => clearInterval(id);
  }, [n]);
  return i;
}

export default function Home() {
  const { t } = useI18n();
  const [toast, setToast] = useToast();
  useEffect(() => {
    if (new URLSearchParams(location.search).has('deleted')) setToast(t('home.deleted'));
  }, []);
  const { local } = useMoney();
  useStartLang('en');
  const now = useRotation(HERO.length);
  const [demo, setDemo] = useState(null); // null = closed, '' = from the start, or a piece id
  const railRef = useRef();
  const [signin, setSignin] = useState(null); // null, 'create' or 'signin'
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { api('/api/me').then(() => setSignedIn(true)).catch(() => {}); }, []);
  const start = () => (signedIn ? navigate('/seller') : setSignin('create'));
  const scrollRail = (dir) => railRef.current?.scrollBy({ left: dir * railRef.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <main className="home">
      <section className="hero">
        {HERO.map((h, k) => (
          <img
            key={h.id}
            className={k === now ? 'on' : ''}
            src={u(h.id, 1200)}
            srcSet={`${u(h.id, 800)} 800w, ${u(h.id, 1200)} 1200w, ${u(h.id, 2000)} 2000w`}
            sizes="100vw"
            alt=""
            loading={k === 0 ? 'eager' : 'lazy'}
            fetchpriority={k === 0 ? 'high' : 'auto'}
          />
        ))}
        <header className="hero-top">
          <span className="wordmark">Tamero</span>
          <div className="hero-right">
            {signedIn
              ? <button type="button" className="hero-signin" onClick={start}>{t('home.yours')}</button>
              : <button type="button" className="hero-signin" onClick={() => setSignin('signin')}>{t('home.signin')}</button>}
            <div className="glass"><LangSwitch /></div>
          </div>
        </header>
        <div className="hero-copy">
          <h1>{t('home.title')}</h1>
          <p>{t('home.body')}</p>
          <div className="hero-actions">
            <button type="button" className="btn light" onClick={start}>{signedIn ? t('home.open') : t('home.cta')}</button>
            <button type="button" className="hero-link" onClick={() => setDemo('')}>{t('home.demo')}</button>
          </div>
        </div>
      </section>
      <section className="showcase">
        {!signedIn && <p className="home-free">{t('home.free')}</p>}
        <button type="button" className="rail-arrow prev" aria-label={t('sale.prev')} onClick={() => scrollRail(-1)}><Icon name="back" size={18} /></button>
        <button type="button" className="rail-arrow next" aria-label={t('sale.next')} onClick={() => scrollRail(1)}><Icon name="next" size={18} /></button>
        <div className="show-rail" ref={railRef}>
          {PIECES.map((p) => (
            <figure key={p.id}>
              <button type="button" onClick={() => setDemo(p.demo)}>
                <span className="framed"><img src={u(p.id, 700)} alt="" loading="lazy" /></span>
                <figcaption><span>{t(p.name)}</span><span className="muted">{local(p.mxn)}</span></figcaption>
              </button>
            </figure>
          ))}
        </div>
      </section>
      <Sections />
      <section className="closing">
        <div className="closing-copy">
          <h2>{t('home.close.title')}</h2>
          <button type="button" className="btn light" onClick={start}>{signedIn ? t('home.open') : t('home.cta')}</button>
        </div>
      </section>
      <Footer />
      {demo !== null && <DemoWindow item={demo} onClose={() => setDemo(null)} />}
      {signin && <SignInWindow mode={signin} photo={u(HERO[0].id, 900)} onClose={() => setSignin(null)} />}
      <Toast text={toast} />
    </main>
  );
}

// Who it's for, how it works, both sides, payments and questions (doc: Tamero homepage,
// panel recommendation and copy). The product-in-use visual goes after the steps, later.
function Sections() {
  const { t } = useI18n();
  const steps = [['home.how.s1', 'home.how.s1b'], ['home.how.s2', 'home.how.s2b'], ['home.how.s3', 'home.how.s3b']];
  const faq = [1, 2, 3, 4];
  return (
    <>
      <Promises onDemo={() => setDemo('')} />
      <section className="hs hs-how">
        <h2 className="hs-title">{t('home.how.title')}</h2>
        <HowFilm steps={steps} />
        <p className="hs-note">{t('home.how.private')}</p>
      </section>
      <section className="hs hs-faq">
        <h2 className="hs-title">{t('home.faq.title')}</h2>
        <div className="hs-qs">
          {faq.map((n) => (
            <details key={n}>
              <summary>{t(`home.faq.q${n}`)}<Icon name="down" size={18} /></summary>
              <p>{t(`home.faq.a${n}`)}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}

// How it works: a 15 s loop of the real seller screens (web/public/home/how-*.mp4, three
// 5 s scenes, one per step) beside the steps. The step being shown is lit, its line fills as
// its scene plays, and tapping a step jumps to its scene. Plays only while on screen; with
// reduced motion it stays on the poster and a tap shows that step's frame.
const SCENE = 5;
function HowFilm({ steps }) {
  const { t, lang } = useI18n();
  const vid = useRef();
  const lines = useRef([]);
  const [step, setStep] = useState(0);
  // Loaded as a blob so tapping a step can seek even where the host doesn't answer range requests.
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let url, live = true;
    setSrc(null);
    fetch(`/home/how-${lang}.mp4`).then((r) => r.blob()).then((b) => { if (live) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => live && setSrc(`/home/how-${lang}.mp4`));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [lang]);
  useEffect(() => {
    const v = vid.current;
    if (!v) return undefined;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf, cur = -1;
    const tick = () => {
      const tt = v.currentTime || 0;
      const k = Math.min(steps.length - 1, Math.floor(tt / SCENE));
      if (k !== cur) { cur = k; setStep(k); }
      lines.current.forEach((l, j) => l?.style.setProperty('--p', j === k ? Math.min(1, (tt - k * SCENE) / SCENE) : 0));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !reduce) v.play().catch(() => {}); else v.pause();
    }, { threshold: 0.3 });
    io.observe(v);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [src]);
  const jump = (k) => {
    const v = vid.current;
    if (!v) return;
    v.currentTime = k * SCENE + (v.paused ? 4.2 : 0.01);
    setStep(k);
  };
  return (
    <div className="how-film">
      <div className="how-video">
        <span className="framed screen">
          <video key={src || lang} ref={vid} src={src || undefined} poster={`/home/how-${lang}.jpg`} muted loop playsInline preload="metadata" aria-hidden="true" />
        </span>
      </div>
      <ol className="hs-steps">
        {steps.map(([a, b], k) => (
          <li key={a} className={k === step ? 'on' : ''}>
            <button type="button" onClick={() => jump(k)} aria-current={k === step}>
              <span className="hs-num" aria-hidden="true">{k + 1}</span>
              <span className="how-step">
                <span className="how-title">{t(a)}</span>
                <span className="how-line" ref={(l) => { lines.current[k] = l; }} />
                <span className="how-desc">{t(b)}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Three promises in one carousel: each slide pairs a picture (a framed piece with its
// placard, or a crop of the real buyer screens in web/public/home) with its copy.
const SLIDE_EVERY = 10000;
function Promises({ onDemo }) {
  const { t, lang } = useI18n();
  const { local } = useMoney();
  const [saved, setSaved] = useState(false);
  const [shared, setShared] = useState([false, false, false]);
  const track = useRef();
  const [at, setAt] = useState(0);
  const slides = [
    {
      key: 'who',
      pic: (
        <>
          <span className="framed"><img src="/home/vase.jpg" alt="" loading="lazy" /></span>
          <div className="listing">
            <p className="placard"><span>{t('home.p1.piece')}</span>{t('home.p1.note')}</p>
            <p className="listing-price">{local(1200)}</p>
            <div className="listing-actions">
              <button type="button" className="btn small" onClick={onDemo}>{t('sale.interested')}</button>
              <button type="button" className="listing-save" aria-label={t('sale.save')} aria-pressed={saved} onClick={() => setSaved((v) => !v)}><Icon name="heart" size={18} fill={saved ? 'currentColor' : 'none'} /></button>
            </div>
          </div>
        </>
      ),
      text: (
        <>
          <h2 className="hs-title">{t('home.who.title')}</h2>
          <p><strong>{t('home.who.lead')}</strong><br />{t('home.who.body')}</p>
          <p><strong>{t('home.who.time')}</strong><br />{t('home.who.timeBody')}</p>
        </>
      ),
    },
    {
      key: 'sides',
      pic: (
        <>
          <figure className="phone buyer"><span className="framed screen"><img src={`/home/buyer-${lang}.jpg`} alt="" loading="lazy" /></span><figcaption>{t('home.sides.buyerView')}</figcaption></figure>
          <figure className="phone seller"><span className="framed screen"><img src={`/home/seller-${lang}.jpg`} alt="" loading="lazy" /></span><figcaption>{t('home.sides.sellerView')}</figcaption></figure>
        </>
      ),
      text: (
        <>
          <h2 className="hs-title">{t('home.sides.title')}</h2>
          <div className="hs-cols">
            <div><h3>{t('home.sides.buyers')}</h3><ul>{[2, 3, 4].map((n) => <li key={n}>{t(`home.sides.b${n}`)}</li>)}</ul></div>
            <div><h3>{t('home.sides.sellers')}</h3><ul>{[1, 2, 3].map((n) => <li key={n}>{t(`home.sides.s${n}`)}</li>)}</ul></div>
          </div>
        </>
      ),
    },
    {
      key: 'pay',
      pic: (
        <>
          <figure className="phone seller-share">
            <div className="share-mini">
              <div className="release">
                <h2 className="h2">{t('panel.payDetails')}</h2>
                <p className="muted small">{shared.some(Boolean) ? t('panel.releasedAt', { when: ago(new Date().toISOString(), lang) }) : t('panel.notReleased')}</p>
                <div className="share-list">
                  {['spei', 'cash', 'address'].map((m, k) => (
                    <div key={m} className="row between line">
                      <span className="share-label"><span className={shared[k] ? 'strong' : ''}>{t(`method.${m}`)}</span></span>
                      <Toggle checked={!!shared[k]} onChange={(v) => setShared((o) => o.map((x, j) => (j === k ? v : x)))} label={t(`method.${m}`)} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <figcaption>{t('home.sides.sellerView')}</figcaption>
          </figure>
          <figure className={`phone buyer-card${shared[0] || shared[1] ? ' clear' : ''}`}>
            <span className="framed screen"><img src={`/home/paycard-${lang}.jpg`} alt="" loading="lazy" /></span>
            <figcaption>{t('home.sides.buyerView')}</figcaption>
          </figure>
        </>
      ),
      text: (
        <>
          <h2 className="hs-title">{t('home.pay.title')}</h2>
          <p>{t('home.pay.body')}</p>
          <ul className="pay-chips">{['card', 'spei', 'cash', 'venmo', 'zelle', 'paypal', 'wise'].map((m) => <li key={m}>{t(`method.${m}`)}</li>)}</ul>
        </>
      ),
    },
  ];
  const dots = useRef([]);
  const goRef = useRef(() => {});
  const go = (i) => goRef.current(i);
  const swipe = useRef(null);
  // One slide at a time: the old one fades and blurs away while the next comes into focus.
  // Each shows for SLIDE_EVERY ms while its marker fills left to right. The clock waits while
  // the carousel is off screen, the tab is hidden, or a mouse rests on it, and starts over
  // whenever the slide changes (after a swipe or a tap on a marker too).
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const mouse = window.matchMedia?.('(hover: hover)').matches;
    let cur = 0, elapsed = 0, last = performance.now(), seen = false, raf;
    const paint = () => dots.current.forEach((d, k) => d?.style.setProperty('--p', k === cur ? (reduce ? 1 : Math.min(elapsed / SLIDE_EVERY, 1)) : 0));
    goRef.current = (i) => { cur = (i + slides.length) % slides.length; elapsed = 0; setAt(cur); paint(); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.4 });
    io.observe(el);
    const tick = (now) => {
      const dt = now - last;
      last = now;
      if (!reduce && seen && !document.hidden && !(mouse && el.matches(':hover'))) {
        elapsed += dt;
        if (elapsed >= SLIDE_EVERY) goRef.current(cur + 1);
      }
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  // On the privacy slide, the seller's switches turn on one by one and the buyer's card
  // comes into focus; they reset when the slide leaves.
  useEffect(() => {
    if (at !== 2) { setShared([false, false, false]); return undefined; }
    const a = setTimeout(() => setShared([true, false, false]), 1300);
    const b = setTimeout(() => setShared([true, true, false]), 1900);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [at]);
  const onDown = (e) => { swipe.current = { x: e.clientX, y: e.clientY }; };
  const onUp = (e) => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0) return;
    const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(at + (dx < 0 ? 1 : -1));
  };
  return (
    <section className="promises" aria-roledescription="carousel" aria-label={t('home.promises')}>
      <div className="promise-dots">
        {slides.map((s, k) => (
          <button key={s.key} ref={(d) => { dots.current[k] = d; }} type="button" className={k === at ? 'on' : ''} aria-label={t('home.slide', { n: k + 1 })} aria-current={k === at} onClick={() => go(k)} />
        ))}
      </div>
      <div className="promise-track" ref={track} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { swipe.current = null; }}>
        {slides.map((s, k) => (
          <article key={s.key} className={`promise promise-${s.key}${k === at ? ' on' : ''}`} aria-roledescription="slide" aria-label={`${k + 1} / ${slides.length}`} aria-hidden={k !== at} inert={k !== at ? '' : undefined}>
            <div className="promise-pic">{s.pic}</div>
            <div className="promise-text">{s.text}</div>
          </article>
        ))}
      </div>
    </section>
  );
}

// The example sale in a window over the homepage: full screen on phones, a phone-sized
// panel on wider screens. It is the real sale page (/s/demo) with example data.
function DemoWindow({ item, onClose }) {
  const { t, lang } = useI18n();
  const panelRef = useRef();
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, []);
  const q = new URLSearchParams({ lang });
  if (item) q.set('item', item);
  const cur = new URLSearchParams(location.search).get('cur');
  if (cur) q.set('cur', cur);
  return (
    <div className="demo-wrap" role="dialog" aria-modal="true" aria-label={t('home.demoTitle')}>
      <div className="demo-scrim" onClick={onClose} />
      <div className="demo-panel" ref={panelRef} tabIndex={-1}>
        <div className="demo-bar">
          <span>{t('home.demoTitle')}</span>
          <button type="button" className="icon-btn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <iframe src={`/s/demo?${q}`} title={t('home.demoTitle')} />
      </div>
    </div>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="foot">
      <nav className="foot-links">
        <Link to="/privacidad">{t('footer.privacy')}</Link>
        <span aria-hidden="true">·</span>
        <Link to="/terminos">{t('footer.terms')}</Link>
        <span aria-hidden="true">·</span>
        <a href="mailto:support@dib.works">{t('footer.contact')}</a>
      </nav>
      <p>{t('footer.made', { year: new Date().getFullYear() })}</p>
    </footer>
  );
}
