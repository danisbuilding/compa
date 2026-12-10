import { useEffect, useState } from 'react';
import { useI18n, useDefaultLang, pick } from '../i18n.jsx';
import { useTheme } from '../themes.js';
import { api, copyText, dateLabel, errorText, Icon, LangSwitch, Loading, mxn, Toast, usd, useLocation, useToast, Brand } from '../lib.jsx';

const USD = ['venmo', 'zelle'];

export default function Request({ token }) {
  const { t, lang } = useI18n();
  const { query } = useLocation();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useToast();
  const [del, setDel] = useState(''); // '', 'ask', 'done'
  const load = () => api(`/api/r/${token}`).then(setD).catch((e) => setError(e.code));
  useEffect(() => {
    load();
  }, [token]);
  useDefaultLang(d?.inquiry.lang);
  useTheme(d?.sale.theme);

  // After Stripe, the webhook may take a few seconds.
  useEffect(() => {
    if (!d || !query.get('paid') || d.inquiry.paid) return;
    const id = setTimeout(load, 2500);
    return () => clearTimeout(id);
  }, [d]);

  if (del === 'done') return <main className="narrow"><header className="bar"><Brand /><LangSwitch /></header><p className="card-pad">{t('req.deleted')}</p></main>;
  if (error) return <main className="narrow"><p className="card-pad">{t('req.notFound')}</p></main>;
  if (!d) return <Loading />;
  const inq = d.inquiry;
  const sellerName = d.seller.name || t('req.theSeller');
  const how = inq.fulfilment === 'own' ? t('flow.own') : t('flow.pickup');
  const when = inq.fulfilment === 'delivery'
    ? `${t('flow.delivery')} · ${[inq.address?.street, inq.address?.colonia].filter(Boolean).join(', ')}`
    : inq.slot_date
      ? `${how} · ${dateLabel(inq.slot_date, lang)} · ${t(`part.${inq.slot_part}.hours`)}`
      : `${how} · ${inq.other_time}`;
  const totalText = d.deliveryPending ? `${mxn(d.total)} MXN + ${t('flow.deliveryFee').toLowerCase()}` : `${mxn(d.total)} MXN`;
  const steps = [
    { label: t('req.sent'), done: true },
    { label: t('req.confirmed', { name: sellerName }), done: !!inq.confirmed_at },
    { label: t('req.pay'), done: inq.paid },
    { label: when, done: inq.status === 'done' },
  ];
  const nowIdx = steps.findIndex((s) => !s.done);

  async function payCard() {
    setBusy(true);
    try {
      const r = await api(`/api/r/${token}/checkout`, { method: 'POST' });
      location.href = r.url;
    } catch (e) {
      setToast(errorText(t, e));
      setBusy(false);
    }
  }
  async function reportPaid() {
    setBusy(true);
    await api(`/api/r/${token}/paid`, { method: 'POST' }).catch(() => {});
    await load();
    setBusy(false);
  }
  const copy = async (s) => setToast((await copyText(s)) ? t('copied') : s);
  async function deleteRequest() {
    setBusy(true);
    try {
      await api(`/api/r/${token}/delete`, { method: 'POST' });
      setDel('done');
    } catch (e) {
      setToast(errorText(t, e));
      setBusy(false);
    }
  }

  return (
    <main className="narrow request">
      {d.demo && window.self === window.top && <p className="preview-bar demo">{t('sale.demo')}</p>}
      <header className="bar">
        <Brand />
        <LangSwitch />
      </header>
      <section className="card-pad stack">
        <div className="row gap">
          <span className="stack-thumbs">
            {d.items.slice(0, 3).map((i) => (i.photo ? <img key={i.id} src={i.photo} alt="" /> : null))}
          </span>
          <div>
            <h1 className="h1">{t('req.title', { name: sellerName })}</h1>
            <p className="muted small">{d.items.length === 1 ? t('req.count1') : t('req.count', { n: d.items.length })} · {totalText}</p>
          </div>
        </div>

        <ol className="steps">
          {steps.map((s, i) => (
            <li key={i} className={s.done ? 'done' : i === nowIdx ? 'now' : ''}>
              <span className="dot" />
              <span>{s.label}</span>
            </li>
          ))}
        </ol>

        {query.get('paid') && !inq.paid && <p className="note">{t('req.confirming')}</p>}
        {inq.paid && <p className="note ok">{t('req.paid')}</p>}

        {!inq.paid && d.released.length > 0 && (
          <div className="pay-box">
            <p className="muted small">{t('req.sharedHow', { name: sellerName })}</p>
            {d.released.map((r) => (
              <div key={r.method} className="pay-method">
                <p className="strong">{t(`method.${r.method}`)}{USD.includes(r.method) && d.fx ? ` · ≈ ${usd(d.total * d.fx)}${d.deliveryPending ? ` + ${t('flow.deliveryFee').toLowerCase()}` : ''}` : ''}</p>
                {r.method === 'card' ? (
                  d.cardAvailable ? (
                    <button className="btn wide" onClick={payCard} disabled={busy}><Icon name="card" size={18} />{t('req.payCard', { total: mxn(d.total) })}</button>
                  ) : (
                    <p className="muted small">{t('req.cardUnavailable')}</p>
                  )
                ) : r.method === 'cash' ? (
                  <p className="small">{r.details.note || t('flow.cashHint')}</p>
                ) : (
                  Object.entries(r.details).filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="row between detail">
                      <span><span className="muted small">{t(`field.${r.method}.${k}`)}</span><br /><span className="mono">{v}</span></span>
                      {['clabe', 'number', 'handle', 'contact', 'link'].includes(k) && (
                        <button className="btn small ghost" onClick={() => copy(v)}><Icon name="copy" size={14} />{t('copy')}</button>
                      )}
                    </div>
                  ))
                )}
              </div>
            ))}
            {d.released.some((r) => r.method !== 'card') && (
              inq.reported_paid_at ? (
                <p className="note">{t('req.reported', { name: sellerName })}</p>
              ) : (
                <button className="btn wide ghost" onClick={reportPaid} disabled={busy}>{t('req.iPaid')}</button>
              )
            )}
          </div>
        )}
        {!inq.paid && d.released.length === 0 && <p className="note">{t('req.waiting', { name: sellerName })}</p>}

        {d.pickupAddress && inq.status !== 'done' && (
          <div className="pay-box">
            <p className="muted small">{inq.fulfilment === 'own' ? t('req.addressOwn', { name: sellerName }) : t('req.address', { name: sellerName })}</p>
            <div className="row between detail">
              <span className="strong">{d.pickupAddress}</span>
              <button className="btn small ghost" onClick={() => copy(d.pickupAddress)}><Icon name="copy" size={14} />{t('copy')}</button>
            </div>
          </div>
        )}

        <ul className="list">
          {d.items.map((i) => (
            <li key={i.id} className="row between">
              <span>{pick(i, 'title', lang)}{i.sold_elsewhere && <span className="muted small"> · {t('req.soldElsewhere')}</span>}</span>
              <span>{mxn(i.price_mxn)}</span>
            </li>
          ))}
          {inq.fulfilment === 'delivery' && (
            <li className="row between"><span>{t('flow.deliveryFee')}</span>{d.deliveryPending ? <span className="muted">{t('flow.feeLater', { name: sellerName })}</span> : <span>{mxn(d.delivery)}</span>}</li>
          )}
          <li className="row between total"><span>{t('flow.total')}</span><strong>{totalText}</strong></li>
        </ul>

        {d.contactLink && (
          <a className="btn wide ghost" href={d.contactLink} target="_blank" rel="noreferrer">
            <Icon name={d.seller.channel === 'email' ? 'mail' : 'chat'} size={18} />
            {t('req.message', { name: sellerName })}
          </a>
        )}
        <a className="link small center" href={`/s/${d.sale.slug}`}>{t('req.backToSale')}</a>

        {del === 'ask' ? (
          <div className="pay-box">
            <p className="small">{t('req.deleteAsk', { name: sellerName })}</p>
            <div className="row gap">
              <button className="btn small" onClick={deleteRequest} disabled={busy}>{t('req.deleteYes')}</button>
              <button className="btn small ghost" onClick={() => setDel('')} disabled={busy}>{t('cancel')}</button>
            </div>
          </div>
        ) : (
          <button className="link small center muted" onClick={() => setDel('ask')}>{t('req.delete')}</button>
        )}
      </section>
      <Toast text={toast} />
    </main>
  );
}
