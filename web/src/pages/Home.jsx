import { useEffect, useRef, useState } from 'react';
import { useI18n, useStartLang } from '../i18n.jsx';
import { api, Icon, LangSwitch, Link, navigate, Toast, useToast } from '../lib.jsx';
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
      <Footer />
      {demo !== null && <DemoWindow item={demo} onClose={() => setDemo(null)} />}
      {signin && <SignInWindow mode={signin} photo={u(HERO[0].id, 900)} onClose={() => setSignin(null)} />}
      <Toast text={toast} />
    </main>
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
