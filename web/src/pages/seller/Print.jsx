// /seller/print: the seller's catalog as a printable lookbook, in the selected language.
// "Download PDF" opens the browser's print screen, where "Save as PDF" makes the file.
import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useI18n, pick } from '../../i18n.jsx';
import { api, Icon, Link, Loading, navigate, Seal } from '../../lib.jsx';
import { money } from '../../money.jsx';
import { useTheme } from '../../themes.js';
import { track } from '../../gossip.js';

function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

export default function Print() {
  const { t, lang } = useI18n();
  const [me, setMe] = useState(null);
  const [items, setItems] = useState(null);

  useEffect(() => {
    api('/api/me').then(setMe).catch((e) => e.status === 401 && navigate('/seller/login', { replace: true }));
    api('/api/items').then((r) => setItems(r.items.filter((i) => i.status !== 'sold'))).catch(() => setItems([]));
  }, []);

  useTheme(me?.sale.theme);
  const title = me ? pick(me.sale, 'title', lang) : '';
  useEffect(() => {
    if (title) document.title = `${title} · Tamero`;
  }, [title]);

  // Open the print screen once every photo has loaded.
  useEffect(() => {
    if (!me || !items || !items.length) return;
    track('pdf_downloaded');
    const imgs = [...document.querySelectorAll('.lb img')];
    Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))))
      .then(() => setTimeout(() => window.print(), 300));
  }, [me, items]);

  const qr = useMemo(() => (me ? qrSvg(me.saleUrl) : ''), [me]);
  if (!me || !items) return <Loading />;

  const cover = items.find((i) => i.photos?.length);
  const month = new Date().toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-US', { month: 'long', year: 'numeric' });

  return (
    <main className="lb">
      <div className="lb-tools no-print">
        <Link to="/seller?tab=pieces" className="btn small ghost"><Icon name="back" size={16} />{t('back')}</Link>
        <button type="button" className="btn small" onClick={() => window.print()}><Icon name="download" size={16} />{t('print.save')}</button>
        <p className="muted small">{t('print.hint')}</p>
      </div>

      <section className="lb-cover">
        <p className="lb-brand"><Seal size={22} />Tamero</p>
        <h1>{title}</h1>
        <p className="lb-meta">{[me.seller.name, me.sale.pickup_area, month].filter(Boolean).join(' · ')}</p>
        {cover && <span className="lb-frame lb-hero"><img src={cover.photos[0].url} alt="" /></span>}
        <div className="lb-qr-row">
          <span className="lb-qr" dangerouslySetInnerHTML={{ __html: qr }} />
          <div>
            <p>{t('print.scan')}</p>
            <p className="lb-url">{me.saleUrl.replace(/^https?:\/\//, '')}</p>
            <p className="lb-count">{items.length === 1 ? t('print.count1') : t('print.count', { n: items.length })}</p>
          </div>
        </div>
      </section>

      {items.length === 0 ? (
        <p className="muted">{t('print.empty')}</p>
      ) : (
        <section className="lb-grid">
          {items.map((i) => (
            <article key={i.id} className="lb-item">
              <span className="lb-frame">{i.photos?.[0] && <img src={i.photos[0].url} alt="" />}</span>
              <div className="lb-line">
                <h2>{pick(i, 'title', lang)}</h2>
                <strong>{money(i.price_mxn, 'MXN')}</strong>
              </div>
              {pick(i, 'desc', lang) && <p className="lb-desc">{pick(i, 'desc', lang)}</p>}
              <p className="lb-tags">{[i.category && t(`cat.${i.category}`), i.room && t(`room.${i.room}`)].filter(Boolean).join(' · ')}</p>
            </article>
          ))}
        </section>
      )}
      <p className="lb-foot">Tamero · {me.saleUrl.replace(/^https?:\/\//, '')}</p>
    </main>
  );
}
