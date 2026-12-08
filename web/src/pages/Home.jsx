import { useEffect, useState } from 'react';
import { useI18n, useStartLang } from '../i18n.jsx';
import { LangSwitch, Link } from '../lib.jsx';
import { useMoney } from '../money.jsx';

// Photos: Unsplash (free to use). Prices are in MXN and shown in the visitor's currency.
const u = (id, w) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const HERO = [
  { id: '1795640010496-c8c895835118', place: 'home.place1' },
  { id: '1775029676739-86443af4010d', place: 'home.place2' },
  { id: '1772442364499-52f96e8fc4d4', place: 'home.place3' },
  { id: '1691036561573-4b76998b60de', place: 'home.place4' },
];
const PIECES = [
  { id: '1579656381229-15bdb188da49', name: 'home.chair', mxn: 3000 },
  { id: '1717416697617-35e85462f812', name: 'home.table', mxn: 3300 },
  { id: '1759647020559-2f91a4290ae4', name: 'home.lamp', mxn: 1700 },
  { id: '1643569556871-91ec60671ed7', name: 'home.vase', mxn: 800 },
  { id: '1564444247765-a377a8bfd0b8', name: 'home.rug', mxn: 4000 },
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
  const { local } = useMoney();
  useStartLang('en');
  const now = useRotation(HERO.length);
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
          <span className="wordmark">Compa</span>
          <div className="glass"><LangSwitch /></div>
        </header>
        <div className="hero-copy">
          <h1>{t('home.title')}</h1>
          <p>{t('home.body')}</p>
          <Link className="btn light" to="/seller/login">{t('home.cta')}</Link>
        </div>
        <p className="hero-place" key={now}>{t(HERO[now].place)}</p>
      </section>
      <section className="showcase">
        <h2>{t('home.from')}</h2>
        <div className="show-rail">
          {PIECES.map((p) => (
            <figure key={p.id}>
              <span className="framed"><img src={u(p.id, 700)} alt="" loading="lazy" /></span>
              <figcaption><span>{t(p.name)}</span><span className="muted">{local(p.mxn)}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>
      <Footer />
    </main>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="foot">
      <span>{t('footer.made')}</span>
      <Link to="/privacidad">{t('footer.privacy')}</Link>
      <a href="https://github.com/danisbuilding/compa" target="_blank" rel="noreferrer">{t('footer.source')}</a>
    </footer>
  );
}
