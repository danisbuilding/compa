import { createContext, useContext, useEffect, useState } from 'react';
import { useI18n, useDefaultLang } from '../../i18n.jsx';
import { api, LangSwitch, Link, Loading, navigate, useLocation, Wordmark, Icon } from '../../lib.jsx';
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
        {page}
      </div>
    </Ctx.Provider>
  );
}
