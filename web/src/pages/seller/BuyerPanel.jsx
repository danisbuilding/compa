import { useEffect, useState } from 'react';
import { useI18n, pick } from '../../i18n.jsx';
import { api, ago, copyText, errorText, Icon, Link, Loading, mxn, phoneLabel, Toast, useToast } from '../../lib.jsx';
import { useSeller } from './SellerApp.jsx';
import { statusLabel, wantLine } from './Inquiries.jsx';

export default function BuyerPanel({ id }) {
  const { t, lang } = useI18n();
  const { me } = useSeller();
  const [d, setD] = useState(null);
  const [pickM, setPickM] = useState([]);
  const [note, setNote] = useState('');
  const [toast, setToast] = useToast();
  const [busy, setBusy] = useState(false);
  const [sendLink, setSendLink] = useState('');

  const load = () =>
    api(`/api/inquiries/${id}`).then((r) => {
      setD(r);
      setNote(r.inquiry.seller_note || '');
      const enabled = Object.entries(me.payments).filter(([, v]) => v.enabled).map(([k]) => k);
      setPickM(r.release ? r.release.methods : enabled.filter((m) => m === r.inquiry.preferred_method || (m === 'card' && r.inquiry.fulfilment === 'delivery')).slice(0, 2));
    });
  useEffect(() => {
    load();
  }, [id]);
  if (!d) return <Loading />;

  const inq = d.inquiry;
  const enabled = Object.entries(me.payments).filter(([, v]) => v.enabled).map(([k]) => k);
  const total = d.items.reduce((s, i) => s + i.price_mxn, 0) + (inq.fulfilment === 'delivery' ? me.sale.delivery_fee_mxn : 0);
  const buyerHi = inq.lang === 'es' ? `Hola ${inq.buyer_name}, soy ${me.seller.name}.` : `Hi ${inq.buyer_name}, it’s ${me.seller.name}.`;

  async function act(fn) {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      setToast(errorText(t, e));
    }
    setBusy(false);
  }

  const release = () =>
    act(async () => {
      const r = await api(`/api/inquiries/${id}/release`, { method: 'POST', body: { methods: pickM } });
      setSendLink(r.link);
    });
  const revoke = () => act(() => api(`/api/inquiries/${id}/revoke`, { method: 'POST' }));
  const setStatus = (status) => act(() => api(`/api/inquiries/${id}/status`, { method: 'POST', body: { status } }));
  const hold = (item, on) => act(() => api(`/api/items/${item.id}/status`, { method: 'PUT', body: on ? { status: 'hold', hold_inquiry_id: id } : { status: 'available' } }));
  const saveNote = () => api(`/api/inquiries/${id}/note`, { method: 'PUT', body: { note } }).then(() => setToast(t('saved'))).catch(() => {});

  return (
    <section className="page">
      <Link to="/seller?tab=inquiries" className="back"><Icon name="back" />{t('tab.inquiries')}</Link>
      <div className="row between">
        <h1 className="h1">{inq.buyer_name}</h1>
        <span className={`pill ${inq.status}`}>{statusLabel(t, inq)}</span>
      </div>
      <p className="muted small">{t('panel.asked', { when: ago(inq.created_at, lang), lang: t(`lang.${inq.lang}`) })}</p>

      <div className="row gap-s wrap">
        {inq.buyer_phone && (
          <a className="btn small" href={`https://wa.me/${inq.buyer_phone}?text=${encodeURIComponent(buyerHi)}`} target="_blank" rel="noreferrer">
            <Icon name="chat" size={16} />{phoneLabel(inq.buyer_phone)}
          </a>
        )}
        {inq.buyer_email && (
          <a className="btn small ghost" href={`mailto:${inq.buyer_email}?body=${encodeURIComponent(buyerHi)}`}>
            <Icon name="mail" size={16} />{inq.buyer_email}
          </a>
        )}
      </div>

      <div className="facts">
        <div><span>{t('panel.wants')}</span><strong>{wantLine(t, lang, inq)}</strong>{inq.fulfilment === 'delivery' && <em>{[inq.address?.street, inq.address?.colonia, inq.address?.cp].filter(Boolean).join(', ')}</em>}</div>
        <div><span>{t('panel.prefers')}</span><strong>{inq.preferred_method ? t(`method.${inq.preferred_method}`) : '—'}</strong></div>
      </div>
      {inq.buyer_reported_paid_at && <p className="note">{t('panel.saysPaid', { when: ago(inq.buyer_reported_paid_at, lang) })}</p>}

      <h2 className="eyebrow">{t('panel.pieces')} · {mxn(total)}</h2>
      <ul className="list">
        {d.items.map((i) => {
          const heldHere = i.status === 'hold' && i.hold_inquiry_id === id;
          const meta = i.status === 'sold'
            ? (i.hold_inquiry_id === id ? t('panel.soldHere') : t('panel.soldOther'))
            : i.status === 'hold'
              ? (heldHere ? t('panel.heldHere', { name: inq.buyer_name }) : t('panel.heldFor', { name: d.holderByItem[i.id] || '—' }))
              : d.othersByItem[i.id] ? t('panel.othersAsked', { n: d.othersByItem[i.id] }) : t('status.available');
          return (
            <li key={i.id} className="piece-row">
              <span className="piece-text">
                <span className="piece-title">{pick(i, 'title', lang)}</span>
                <span className="muted small">{mxn(i.price_mxn)} · {meta}</span>
              </span>
              {i.status !== 'sold' && (
                <button className={`btn small ${heldHere ? '' : 'ghost'}`} disabled={busy} onClick={() => hold(i, !heldHere)}>
                  {heldHere ? t('panel.held') : t('panel.hold')}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className="release">
        <h2 className="h2">{t('panel.payDetails')}</h2>
        <p className="muted small">
          {d.release ? t('panel.releasedAt', { when: ago(d.release.released_at, lang) }) : t('panel.notReleased')}
        </p>
        {enabled.length === 0 ? (
          <p className="note">{t('panel.noMethods')} <Link to="/seller?tab=settings">{t('tab.settings')}</Link></p>
        ) : (
          <div className="chips">
            {enabled.map((m) => (
              <button key={m} type="button" className="chip-btn" aria-pressed={pickM.includes(m)} onClick={() => setPickM((xs) => (xs.includes(m) ? xs.filter((x) => x !== m) : [...xs, m]))}>
                {t(`method.${m}`)}
              </button>
            ))}
          </div>
        )}
        <div className="row gap-s wrap">
          <button className="btn" disabled={busy || !pickM.length} onClick={release}>
            {d.release ? t('panel.updateRelease') : t('panel.release', { name: inq.buyer_name })}
          </button>
          {d.release && <button className="btn ghost" disabled={busy} onClick={revoke}>{t('panel.takeBack')}</button>}
        </div>
        {sendLink && (
          <a className="btn wide" href={sendLink} target="_blank" rel="noreferrer" onClick={() => setSendLink('')}>
            <Icon name={inq.buyer_phone ? 'chat' : 'mail'} size={16} />
            {t('panel.sendTo', { name: inq.buyer_name })}
          </a>
        )}
        <button className="link small" onClick={async () => setToast((await copyText(d.requestUrl)) ? t('copied') : d.requestUrl)}>
          {t('panel.copyRequest')}
        </button>
      </div>

      <div className="grid2">
        <button className="btn ghost" disabled={busy || inq.status === 'paid'} onClick={() => setStatus('paid')}>{t('panel.markPaid')}</button>
        <button className="btn ghost" disabled={busy || inq.status === 'done'} onClick={() => setStatus('done')}>{inq.fulfilment === 'delivery' ? t('panel.markDelivered') : t('panel.markPicked')}</button>
      </div>
      {d.payments.length > 0 && (
        <p className="muted small">{d.payments.map((p) => `${t(`method.${p.method}`)} ${mxn(p.amount_mxn)} · ${t(`pay.${p.status}`)}`).join(' — ')}</p>
      )}

      <details className="msg">
        <summary>{t('panel.theirMessage')}</summary>
        <p className="pre">{inq.message}</p>
      </details>
      <label className="field">
        <span className="field-label">{t('panel.note')}</span>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder={t('panel.notePh')} />
      </label>
      {!['cancelled', 'done', 'paid'].includes(inq.status) && (
        <button className="link muted small" onClick={() => setStatus('cancelled')}>{t('panel.cancel')}</button>
      )}
      <Toast text={toast} />
    </section>
  );
}
