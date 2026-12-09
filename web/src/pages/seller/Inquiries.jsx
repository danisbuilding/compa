import { useEffect, useState } from 'react';
import { useI18n, pick } from '../../i18n.jsx';
import { api, ago, dateLabel, Link, Loading, mxn, Segmented } from '../../lib.jsx';

export function statusLabel(t, inq) {
  if (inq.status === 'new' && inq.buyer_reported_paid_at) return t('inq.saysPaid');
  return t(`inq.status.${inq.status}`);
}

export function wantLine(t, lang, inq) {
  if (inq.fulfilment === 'delivery') return `${t('inq.delivery')} · ${[inq.address?.colonia].filter(Boolean).join('')}`;
  const how = inq.fulfilment === 'own' ? t('inq.own') : t('inq.pickup');
  if (inq.slot_date) return `${how} · ${dateLabel(inq.slot_date, lang)} · ${t(`part.${inq.slot_window}`)}`;
  return `${how} · ${inq.other_time}`;
}

export default function Inquiries() {
  const { t, lang } = useI18n();
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState('open');
  useEffect(() => {
    api('/api/inquiries').then((r) => setList(r.inquiries));
  }, []);
  if (!list) return <Loading />;

  const shown = list.filter((i) =>
    filter === 'open' ? ['new', 'released'].includes(i.status) : filter === 'paid' ? ['paid', 'done'].includes(i.status) : true
  );

  return (
    <section className="page">
      <Segmented
        label={t('inq.filter')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'open', label: t('inq.open') },
          { value: 'paid', label: t('inq.paidDone') },
          { value: 'all', label: t('inq.all') },
        ]}
      />
      {shown.length === 0 ? (
        <div className="empty">
          <p className="h2">{t('inq.emptyTitle')}</p>
          <p className="muted">{t('inq.emptyBody')}</p>
        </div>
      ) : (
        <ul className="list">
          {shown.map((inq) => (
            <li key={inq.id}>
              <Link to={`/seller/inquiries/${inq.id}`} className="inq-row">
                <span className="row between">
                  <strong>{inq.buyer_name}</strong>
                  <span className={`pill ${inq.status}`}>{statusLabel(t, inq)}</span>
                </span>
                <span className="small">{inq.items.map((i) => pick(i, 'title', lang)).join(', ')} · {mxn(inq.items.reduce((s, i) => s + i.price_mxn, 0))}</span>
                <span className="muted small">
                  {wantLine(t, lang, inq)}
                  {inq.preferred_method ? ` · ${t(`method.${inq.preferred_method}`)}` : ''} · {ago(inq.created_at, lang)}
                </span>
                <span className="muted small">{inq.released ? t('inq.releasedList', { methods: inq.released.map((m) => t(`method.${m}`)).join(' + ') }) : t('inq.notReleased')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
