import { useEffect, useState } from 'react';
import { useI18n, pick } from '../../i18n.jsx';
import { api, copyText, errorText, Icon, Link, Loading, mxn, Segmented, Toast, useToast } from '../../lib.jsx';
import { useSeller } from './SellerApp.jsx';
import { track } from '../../gossip.js';

export default function Pieces() {
  const { t, lang } = useI18n();
  const { me, reload } = useSeller();
  const [items, setItems] = useState(null);
  const [toast, setToast] = useToast();
  const load = () => api('/api/items').then((r) => setItems(r.items));
  useEffect(() => {
    load();
  }, []);

  async function setStatus(item, status) {
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, status } : x)));
    try {
      await api(`/api/items/${item.id}/status`, { method: 'PUT', body: { status } });
    } catch (e) {
      setToast(errorText(t, e));
      load();
    }
  }

  async function setSaleStatus(status) {
    try {
      await api('/api/sale', { method: 'PUT', body: { status } });
      reload();
    } catch (e) {
      setToast(errorText(t, e));
    }
  }

  const saleTitle = pick(me.sale, 'title', lang);
  const shareText = `${saleTitle}\n${me.saleUrl}`;
  const counts = items ? { live: items.filter((i) => i.status !== 'sold').length, sold: items.filter((i) => i.status === 'sold').length } : null;

  return (
    <section className="page">
      <div className="share-card">
        <div className="row between">
          <div>
            <p className="eyebrow">{t('pieces.yourSale')}</p>
            <h2 className="h2">{saleTitle}</h2>
          </div>
          <Segmented
            label={t('pieces.saleStatus')}
            value={me.sale.status === 'live' ? 'live' : 'draft'}
            onChange={setSaleStatus}
            options={[{ value: 'draft', label: t('pieces.draft') }, { value: 'live', label: t('pieces.live') }]}
          />
        </div>
        <p className="muted small break">{me.saleUrl}</p>
        {me.sale.status !== 'live' && <p className="note">{t('pieces.draftNote')}</p>}
        <div className="row gap-s wrap">
          <a className="btn small" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" onClick={() => track('link_shared', 'whatsapp')}>
            <Icon name="chat" size={16} />
            {t('pieces.shareWa')}
          </a>
          <button className="btn small ghost" onClick={async () => { track('link_shared', 'copy'); setToast((await copyText(me.saleUrl)) ? t('copied') : me.saleUrl); }}>
            <Icon name="copy" size={16} />
            {t('pieces.copyLink')}
          </button>
          <Link className="btn small ghost" to="/seller/print">
            <Icon name="download" size={16} />
            {t('print.cta')}
          </Link>
        </div>
      </div>

      {counts && (
        <div className="stats">
          <div><span>{t('pieces.listed')}</span><strong>{counts.live}</strong></div>
          <div><span>{t('pieces.sold')}</span><strong>{counts.sold}</strong></div>
          <div><span>{t('pieces.earned')}</span><strong>{mxn(items.filter((i) => i.status === 'sold').reduce((s, i) => s + i.price_mxn, 0))}</strong></div>
        </div>
      )}

      {!items ? (
        <Loading />
      ) : items.length === 0 ? (
        <div className="empty">
          <p className="h2">{t('pieces.emptyTitle')}</p>
          <p className="muted">{t('pieces.emptyBody')}</p>
        </div>
      ) : (
        <ul className="list">
          {items.map((i) => (
            <li key={i.id} className="piece-row">
              <Link to={`/seller/items/${i.id}`} className="piece-main">
                {i.photos[0] ? <img src={i.photos[0].url} alt="" className={`thumb ${i.status === 'sold' ? 'dim' : ''}`} /> : <span className="thumb empty-thumb"><Icon name="camera" /></span>}
                <span className="piece-text">
                  <span className="piece-title">{pick(i, 'title', lang)}</span>
                  <span className="muted small">
                    {mxn(i.price_mxn)}
                    {i.interested ? ` · ${t('pieces.interested', { n: i.interested })}` : ''}
                  </span>
                </span>
              </Link>
              <Segmented
                label={t('pieces.status')}
                value={i.status}
                onChange={(s) => setStatus(i, s)}
                options={[
                  { value: 'available', label: t('status.available') },
                  { value: 'hold', label: t('status.hold') },
                  { value: 'sold', label: t('status.sold') },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      <Link to="/seller/items/new" className="fab">
        <Icon name="plus" size={18} stroke={2} />
        {t('pieces.add')}
      </Link>
      <Toast text={toast} />
    </section>
  );
}
