import { createContext, useContext, useEffect, useState } from 'react';
import { useI18n, useDefaultLang } from '../../i18n.jsx';
import { api, errorText, LangSwitch, Link, Loading, navigate, useLocation, Wordmark, Icon } from '../../lib.jsx';
import { pick } from '../../i18n.jsx';
import Pieces from './Pieces.jsx';
import ItemEditor from './ItemEditor.jsx';
import Inquiries from './Inquiries.jsx';
import BuyerPanel from './BuyerPanel.jsx';
import Availability from './Availability.jsx';
import Settings from './Settings.jsx';

const Ctx = createContext(null);
export const useSeller = () => useContext(Ctx);

export default function SellerApp({ path }) {
  const { t } = useI18n();
  const { query } = useLocation();
  const [me, setMe] = useState(null);
  const reload = () =>
    api('/api/me')
      .then(setMe)
      .catch((e) => e.status === 401 && navigate('/seller/login', { replace: true }));
  useEffect(() => {
    reload();
  }, []);
  useDefaultLang(me?.seller.ui_lang);
  // A new seller stays on Settings until she leaves it herself, not the moment her name saves.
  useEffect(() => {
    if (me && !me.seller.name && path === '/seller' && !query.get('tab')) navigate('/seller?tab=settings', { replace: true });
  }, [me]);
  if (!me) return <Loading />;

  const saveLang = (l) => api('/api/me', { method: 'PUT', body: { ui_lang: l } }).catch(() => {});
  let m, page;
  if (path === '/seller/items/new') page = <ItemEditor id={null} />;
  else if ((m = path.match(/^\/seller\/items\/([^/]+)$/))) page = <ItemEditor id={m[1]} />;
  else if ((m = path.match(/^\/seller\/inquiries\/([^/]+)$/))) page = <BuyerPanel id={m[1]} />;
  else {
    const needsSetup = !me.seller.name;
    const tab = query.get('tab') || (needsSetup ? 'settings' : 'pieces');
    const tabs = [
      ['pieces', t('tab.pieces')],
      ['inquiries', t('tab.inquiries'), me.counts.new_inquiries],
      ['availability', t('tab.availability')],
      ['settings', t('tab.settings')],
    ];
    page = (
      <>
        <nav className="tabs" aria-label={t('tab.label')}>
          {tabs.map(([k, label, badge]) => (
            <Link key={k} to={`/seller?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>
              {label}
              {badge ? <span className="badge">{badge}</span> : null}
            </Link>
          ))}
        </nav>
        {tab === 'pieces' && <Pieces />}
        {tab === 'inquiries' && <Inquiries />}
        {tab === 'availability' && <Availability />}
        {tab === 'settings' && <Settings />}
      </>
    );
  }

  return (
    <Ctx.Provider value={{ me, reload }}>
      <div className="seller">
        <header className="bar">
          <Wordmark to="/seller" />
          <div className="row gap-s">
            <a className="icon-btn" href={me.saleUrl} target="_blank" rel="noreferrer" aria-label={t('seller.viewSale')} title={t('seller.viewSale')}>
              <Icon name="eye" />
            </a>
            <LangSwitch onChange={saveLang} />
          </div>
        </header>
        <SaleSwitch me={me} reload={reload} />
        <PlanBanner plan={me.plan} />
        {page}
      </div>
    </Ctx.Provider>
  );
}

// Which of the account's sales (up to 10) every screen works on, and a way to start another.
function SaleSwitch({ me, reload }) {
  const { t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sales = me.sales || [];
  const max = me.plan?.maxSales || 10;
  const pickSale = async (id) => {
    if (id === me.sale.id) return;
    setBusy(true);
    await api(`/api/sales/${id}/select`, { method: 'POST' }).catch(() => {});
    await reload();
    setBusy(false);
    navigate('/seller', { replace: true });
  };
  const newSale = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/api/sales', { method: 'POST', body: { lang } });
      await reload();
      navigate('/seller?tab=settings');
    } catch (e) {
      setError(errorText(t, e));
    }
    setBusy(false);
  };
  return (
    <div className="sale-switch">
      {sales.length > 1 ? (
        <label className="sale-pick">
          <span className="sr-only">{t('sales.pick')}</span>
          <select value={me.sale.id} onChange={(e) => pickSale(e.target.value)} disabled={busy}>
            {sales.map((s) => (
              <option key={s.id} value={s.id}>{pick(s, 'title', lang)}{s.new_inquiries ? ` · ${t('sales.new', { n: s.new_inquiries })}` : ''}</option>
            ))}
          </select>
        </label>
      ) : (
        <span className="muted small">{t('sales.count', { n: sales.length, max })}</span>
      )}
      <button type="button" className="link small" onClick={newSale} disabled={busy || sales.length >= max}>
        {sales.length >= max ? t('sales.full', { max }) : t('sales.newSale')}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

// Shown only once billing is on: the free week's countdown, or a paused account's way back.
function PlanBanner({ plan }) {
  const { t } = useI18n();
  if (!plan?.billing) return null;
  if (plan.active && plan.state !== 'trial') return null;
  const days = plan.trialEnds ? Math.max(0, Math.ceil((Date.parse(plan.trialEnds) - Date.now()) / 86400000)) : 0;
  return (
    <div className={`plan-banner${plan.active ? '' : ' off'}`}>
      <p className="small">{plan.active ? t('plan.trialLeft', { n: days }) : t('plan.pausedBanner')}</p>
      <Link className="btn small" to="/seller?tab=settings#plan">{t('plan.keepSelling')}</Link>
    </div>
  );
}
