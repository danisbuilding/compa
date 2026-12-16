import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n.jsx';
import { api, errorText, Field, Icon, navigate, phoneLabel, Segmented, Toast, Toggle, useLocation, useToast } from '../../lib.jsx';
import { THEMES } from '../../themes.js';
import { useSeller } from './SellerApp.jsx';

const METHODS = ['card', 'spei', 'debit_card', 'cash', 'venmo', 'zelle', 'paypal', 'wise'];
const FIELDS = {
  spei: [['clabe', 'numeric'], ['holder'], ['bank']],
  debit_card: [['number', 'numeric'], ['holder'], ['bank']],
  cash: [['note']],
  venmo: [['handle']],
  zelle: [['contact'], ['holder']],
  paypal: [['link']],
  wise: [['contact'], ['holder']],
};

export default function Settings() {
  const { t, lang } = useI18n();
  const { me, reload } = useSeller();
  const { query } = useLocation();
  const [toast, setToast] = useToast();
  const s = me.seller;
  const [info, setInfo] = useState({ name: s.name, phone: s.phone ? phoneLabel(s.phone) : '', contact_email: s.contact_email || '', primary_channel: s.primary_channel, notify_email: s.notify_email });
  const [sale, setSale] = useState({
    title: lang === 'es' ? me.sale.title_es : me.sale.title_en,
    slug: me.sale.slug,
    default_lang: me.sale.default_lang,
    pickup_area: me.sale.pickup_area,
    pickup_address: me.sale.pickup_address || '',
    delivery_enabled: !!me.sale.delivery_enabled,
    own_delivery_enabled: !!me.sale.own_delivery_enabled,
  });
  const [pay, setPay] = useState(me.payments);
  const [theme, setTheme] = useState(me.sale.theme || 'sand');
  const pickTheme = (id) => {
    setTheme(id);
    run('theme', () => api('/api/sale', { method: 'PUT', body: { theme: id } }));
  };
  const [stripe, setStripe] = useState({ connected: s.stripe_connected, ready: s.stripe_ready });
  const [country, setCountry] = useState('MX');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (query.get('stripe') || s.stripe_connected) {
      api('/api/stripe/status').then((r) => {
        setStripe(r);
        if (r.ready !== s.stripe_ready) reload();
      }).catch(() => {});
    }
  }, []);

  async function run(key, fn, ok = t('saved')) {
    setBusy(key);
    try {
      await fn();
      await reload();
      setToast(ok);
    } catch (e) {
      setToast(errorText(t, e));
    }
    setBusy('');
  }

  const saveInfo = (e) => {
    e.preventDefault();
    run('info', () => api('/api/me', { method: 'PUT', body: info }));
  };
  const saveSale = (e) => {
    e.preventDefault();
    run('sale', () => api('/api/sale', { method: 'PUT', body: { ...sale, title_lang: lang } }));
  };
  const savePay = () => run('pay', async () => {
    const r = await api('/api/me/payments', { method: 'PUT', body: pay });
    setPay(r.payments);
  });
  const connect = () =>
    run('stripe', async () => {
      const r = await api('/api/stripe/onboard', { method: 'POST', body: { country } });
      location.href = r.url;
    }, t('settings.stripeOpening'));
  const [delAsk, setDelAsk] = useState(false);
  async function deleteAccount() {
    setBusy('delete');
    try {
      await api('/api/me/delete', { method: 'POST', body: { confirm: true } });
      location.replace('/?deleted=1'); // full reload: nothing of the account stays in memory
    } catch (e) {
      setToast(errorText(t, e));
      setBusy('');
    }
  }
  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    navigate('/');
  };

  const setM = (m, patch) => setPay((p) => ({ ...p, [m]: { ...p[m], ...patch } }));
  const setD = (m, f, v) => setPay((p) => ({ ...p, [m]: { ...p[m], details: { ...p[m].details, [f]: v } } }));

  return (
    <section className="page settings">
      {!s.name && <p className="note">{t('settings.welcome')}</p>}

      <form className="block" onSubmit={saveInfo}>
        <h2 className="eyebrow">{t('settings.you')}</h2>
        <Field label={t('settings.name')}><input value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} required maxLength={80} /></Field>
        <Field label={t('settings.phone')} hint={t('settings.phoneHint')}>
          <input inputMode="tel" autoComplete="tel" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} placeholder="+52 55 1234 5678" />
        </Field>
        <Field label={t('settings.email')}>
          <input type="email" inputMode="email" value={info.contact_email} onChange={(e) => setInfo({ ...info, contact_email: e.target.value })} placeholder="you@example.com" />
        </Field>
        <p className="muted small">{t('settings.oneRequired')}</p>
        <div className="field">
          <span className="field-label">{t('settings.channel')}</span>
          <Segmented
            label={t('settings.channel')}
            value={info.primary_channel}
            onChange={(v) => setInfo({ ...info, primary_channel: v })}
            options={[{ value: 'whatsapp', label: 'WhatsApp' }, { value: 'email', label: t('settings.emailOpt') }]}
          />
        </div>
        <div className="row between line">
          <span>{t('settings.notify')}</span>
          <Toggle checked={info.notify_email} onChange={(v) => setInfo({ ...info, notify_email: v })} label={t('settings.notify')} />
        </div>
        <button className="btn" disabled={busy === 'info'}>{t('save')}</button>
      </form>

      <form className="block" onSubmit={saveSale}>
        <h2 className="eyebrow">{t('settings.sale')}</h2>
        <Field label={t('settings.saleTitle')} hint={t('settings.saleTitleHint')}><input value={sale.title} onChange={(e) => setSale({ ...sale, title: e.target.value })} maxLength={80} /></Field>
        <Field label={t('settings.link')} hint={`${me.saleUrl.replace(/^https?:\/\//, '').replace(/\/s\/.*$/, '')}/s/${sale.slug}`}>
          <input value={sale.slug} onChange={(e) => setSale({ ...sale, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} maxLength={40} />
        </Field>
        <div className="field">
          <span className="field-label">{t('settings.startLang')}</span>
          <Segmented label={t('settings.startLang')} value={sale.default_lang} onChange={(v) => setSale({ ...sale, default_lang: v })} options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} />
          <span className="field-hint">{t('settings.startLangHint')}</span>
        </div>
        <Field label={t('settings.pickupArea')} hint={t('settings.pickupAreaHint')}><input value={sale.pickup_area} onChange={(e) => setSale({ ...sale, pickup_area: e.target.value })} placeholder={t('settings.pickupPh')} maxLength={80} /></Field>
        <Field label={t('settings.pickupAddress')} hint={t('settings.pickupAddressHint')}><input value={sale.pickup_address} onChange={(e) => setSale({ ...sale, pickup_address: e.target.value })} autoComplete="street-address" maxLength={200} /></Field>
        <div className="row between line">
          <span>{t('settings.delivery')}</span>
          <Toggle checked={sale.delivery_enabled} onChange={(v) => setSale({ ...sale, delivery_enabled: v })} label={t('settings.delivery')} />
        </div>
        {sale.delivery_enabled && <p className="muted small">{t('settings.deliveryHint')}</p>}
        <div className="row between line">
          <span>{t('settings.ownDelivery')}</span>
          <Toggle checked={sale.own_delivery_enabled} onChange={(v) => setSale({ ...sale, own_delivery_enabled: v })} label={t('settings.ownDelivery')} />
        </div>
        {sale.own_delivery_enabled && <p className="muted small">{t('settings.ownDeliveryHint')}</p>}
        <button className="btn" disabled={busy === 'sale'}>{t('save')}</button>
      </form>

      <div className="block">
        <h2 className="eyebrow">{t('settings.colors')}</h2>
        <p className="muted small">{t('settings.colorsHint')}</p>
        <div className="themes" role="radiogroup" aria-label={t('settings.colors')}>
          {THEMES.map((th) => (
            <button
              key={th.id}
              type="button"
              role="radio"
              className="theme-opt"
              aria-checked={theme === th.id}
              aria-pressed={theme === th.id}
              disabled={busy === 'theme'}
              onClick={() => pickTheme(th.id)}
            >
              <span className="theme-sw" aria-hidden="true">{th.sw.map((c) => <i key={c} style={{ background: c }} />)}</span>
              <span className="theme-name">{t(`theme.${th.id}`)}</span>
            </button>
          ))}
        </div>
        <a className="link small" href={`/s/${me.sale.slug}?theme=${theme}`} target="_blank" rel="noreferrer">{t('settings.colorsPreview')}</a>
      </div>

      <div className="block">
        <h2 className="eyebrow">{t('settings.payments')}</h2>
        <p className="muted small">{t('settings.paymentsHint')}</p>
        {METHODS.map((m) => (
          <div key={m} className="method">
            <div className="row between">
              <span className={pay[m].enabled ? 'strong' : 'muted'}>{t(`method.${m}`)}</span>
              <Toggle
                checked={pay[m].enabled}
                onChange={(v) => (m === 'card' && !stripe.ready ? setToast(t('settings.connectFirst')) : setM(m, { enabled: v }))}
                label={t(`method.${m}`)}
              />
            </div>
            {m === 'card' && (
              <div className="stripe">
                {stripe.ready ? (
                  <p className="small">{t('settings.stripeReady')}</p>
                ) : (
                  <>
                    <p className="muted small">{stripe.connected ? t('settings.stripeUnfinished') : t('settings.stripeIntro')}</p>
                    <div className="row gap-s wrap">
                      {!stripe.connected && (
                        <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label={t('settings.bankCountry')}>
                          <option value="MX">{t('settings.countryMX')}</option>
                          <option value="US">{t('settings.countryUS')}</option>
                        </select>
                      )}
                      <button className="btn small" type="button" onClick={connect} disabled={busy === 'stripe'}>
                        <Icon name="external" size={15} />
                        {stripe.connected ? t('settings.stripeContinue') : t('settings.stripeConnect')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {pay[m].enabled && FIELDS[m] && (
              <div className="method-fields">
                {FIELDS[m].map(([f, mode]) => (
                  <input
                    key={f}
                    aria-label={t(`field.${m}.${f}`)}
                    placeholder={t(`field.${m}.${f}`)}
                    inputMode={mode}
                    value={pay[m].details[f] || ''}
                    onFocus={(e) => String(e.target.value).startsWith('••••') && e.target.select()}
                    onChange={(e) => setD(m, f, e.target.value)}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
        <button className="btn" onClick={savePay} disabled={busy === 'pay'}>{t('settings.savePayments')}</button>
      </div>

      {me.plan && (me.plan.billing || PLAN_PREVIEW.includes(new URLSearchParams(location.search).get('plan'))) && <PlanBlock plan={me.plan} />}

      <div className="block">
        <p className="muted small">{t('settings.signedInAs', { email: s.login_email })}</p>
        <button className="link" onClick={logout}>{t('settings.logout')}</button>
      </div>

      <div className="block">
        <h2 className="eyebrow">{t('settings.deleteTitle')}</h2>
        {delAsk ? (
          <>
            <p className="small">{t('settings.deleteAsk')}</p>
            <div className="row gap">
              <button className="btn small danger" onClick={deleteAccount} disabled={busy === 'delete'}>{t('settings.deleteYes')}</button>
              <button className="btn small ghost" onClick={() => setDelAsk(false)} disabled={busy === 'delete'}>{t('cancel')}</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small">{t('settings.deleteHint')}</p>
            <button className="link" onClick={() => setDelAsk(true)}>{t('settings.deleteAccount')}</button>
          </>
        )}
      </div>
      <Toast text={toast} />
    </section>
  );
}

// The yearly plan: where the account stands, and Stripe Checkout (Managed Payments) or the
// customer page to change it. Shown only once billing is on, or (for DP's live test before
// launch) on /seller?tab=settings&plan=preview and Stripe's return to it. Remove at launch.
const PLAN_PREVIEW = ['preview', 'paid', 'cancelled'];
function PlanBlock({ plan }) {
  const { t, lang } = useI18n();
  const { query } = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const date = (iso) => new Date(iso).toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  const days = plan.trialEnds ? Math.max(0, Math.ceil((Date.parse(plan.trialEnds) - Date.now()) / 86400000)) : 0;
  const go = async (path) => {
    setBusy(true);
    setError('');
    try {
      const r = await api(path, { method: 'POST' });
      location.href = r.url;
    } catch (e) {
      setError(errorText(t, e));
      setBusy(false);
    }
  };
  let line;
  if (plan.state === 'comp') line = t('plan.comp');
  else if (plan.state === 'paid') line = t(plan.renews ? 'plan.paidRenews' : 'plan.paidEnds', { date: date(plan.paidUntil) });
  else if (plan.state === 'trial') line = t('plan.trialLeft', { n: days });
  else if (plan.state === 'not_started') line = t('plan.notStarted');
  else line = t('plan.pausedBanner');
  const paidUp = plan.state === 'paid' || plan.state === 'comp';
  return (
    <div className="block" id="plan">
      <h2 className="eyebrow">{t('plan.title')}</h2>
      {query.get('plan') === 'paid' && <p className="note ok">{t('plan.thanks')}</p>}
      <p className="small">{line}</p>
      <p className="muted small">{t('plan.terms')}</p>
      {!paidUp && <button className="btn" onClick={() => go('/api/billing/checkout')} disabled={busy}>{t('plan.start')}</button>}
      {plan.state === 'paid' && <button className="link" onClick={() => go('/api/billing/portal')} disabled={busy}>{t('plan.manage')}</button>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
