import { useEffect, useState } from 'react';
import { useI18n, pick } from '../../i18n.jsx';
import { api, ago, copyText, errorText, Icon, Link, Loading, mxn, phoneLabel, Toast, Toggle, useToast } from '../../lib.jsx';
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
  const [fee, setFee] = useState('');

  const load = () =>
    api(`/api/inquiries/${id}`).then((r) => {
      setD(r);
      setNote(r.inquiry.seller_note || '');
      setFee(r.inquiry.delivery_fee_mxn == null ? '' : String(r.inquiry.delivery_fee_mxn));
      setPickM(r.release ? r.release.methods : []);
    });
  useEffect(() => {
    load();
  }, [id]);
  if (!d) return <Loading />;

  const inq = d.inquiry;
  const enabled = Object.entries(me.payments).filter(([, v]) => v.enabled).map(([k]) => k);
  const isDelivery = inq.fulfilment === 'delivery';
  const total = d.items.reduce((s, i) => s + i.price_mxn, 0) + (isDelivery ? inq.delivery_fee_mxn || 0 : 0);
  const shareable = [...enabled, ...(!isDelivery && me.sale.pickup_address ? ['address'] : [])];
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

  // Each switch shows or hides one thing on the buyer's request page right away.
  const share = (m, on) => {
    const methods = on ? [...pickM.filter((x) => x !== m), m] : pickM.filter((x) => x !== m);
    setPickM(methods);
    act(async () => {
      const r = await api(`/api/inquiries/${id}/release`, { method: 'POST', body: { methods } });
      setSendLink(r.link || '');
    });
  };
  const saveFee = () =>
    act(async () => {
      await api(`/api/inquiries/${id}/delivery`, { method: 'PUT', body: { fee: fee === '' ? null : Number(fee) } });
      setToast(t('saved'));
    });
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
        <div><span>{t('panel.wants')}</span><strong>{wantLine(t, lang, inq)}</strong>{isDelivery && <em>{[inq.address?.street, inq.address?.colonia, inq.address?.cp].filter(Boolean).join(', ')}</em>}</div>
        <div><span>{t('panel.prefers')}</span><strong>{inq.preferred_method ? t(`method.${inq.preferred_method}`) : '—'}</strong></div>
      </div>
      {inq.buyer_reported_paid_at && <p className="note">{t('panel.saysPaid', { when: ago(inq.buyer_reported_paid_at, lang) })}</p>}

      {isDelivery && (
        <div className="block fee-block">
          <label className="field">
            <span className="field-label">{t('panel.deliveryCost')}</span>
            <div className="row gap-s">
              <input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value.replace(/\D/g, ''))} placeholder={t('panel.deliveryCostPh')} aria-label={t('panel.deliveryCost')} />
              <button className="btn" disabled={busy || fee === String(inq.delivery_fee_mxn ?? '')} onClick={saveFee}>{t('save')}</button>
            </div>
            <span className="field-hint">{inq.delivery_fee_mxn == null ? t('panel.deliveryCostHint', { name: inq.buyer_name }) : t('panel.deliveryCostSet')}</span>
          </label>
        </div>
      )}

      <h2 className="eyebrow">{t('panel.pieces')} · {mxn(total)}{isDelivery && inq.delivery_fee_mxn == null ? ` + ${t('flow.deliveryFee').toLowerCase()}` : ''}</h2>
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
        {enabled.length === 0 && <p className="note">{t('panel.noMethods')} <Link to="/seller?tab=settings">{t('tab.settings')}</Link></p>}
        <div className="share-list">
          {shareable.map((m) => (
            <div key={m} className="row between line">
              <span className="share-label">
                <span className={pickM.includes(m) ? 'strong' : ''}>{t(`method.${m}`)}</span>
                {m === 'address' && <span className="muted small">{me.sale.pickup_address}</span>}
              </span>
              <Toggle checked={pickM.includes(m)} onChange={(v) => share(m, v)} label={t(`method.${m}`)} />
            </div>
          ))}
        </div>
        {!isDelivery && !me.sale.pickup_address && (
          <p className="muted small">{t('panel.addAddress')} <Link to="/seller?tab=settings">{t('tab.settings')}</Link></p>
        )}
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
        <button className="btn ghost" disabled={busy || inq.status === 'done'} onClick={() => setStatus('done')}>{isDelivery || inq.fulfilment === 'own' ? t('panel.markDelivered') : t('panel.markPicked')}</button>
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
