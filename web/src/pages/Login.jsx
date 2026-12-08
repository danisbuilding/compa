import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { api, errorText, Field, LangSwitch, useLocation, Wordmark } from '../lib.jsx';

export default function Login() {
  const { t, lang } = useI18n();
  const { query } = useLocation();
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState(query.get('expired') ? t('login.expired') : '');
  const [devLink, setDevLink] = useState('');

  async function submit(e) {
    e.preventDefault();
    setState('sending');
    setError('');
    try {
      const r = await api('/api/auth/request', { method: 'POST', body: { email, lang } });
      if (r.devLink) setDevLink(r.devLink);
      setState('sent');
    } catch (err) {
      setError(errorText(t, err));
      setState('idle');
    }
  }

  return (
    <main className="narrow">
      <header className="bar">
        <Wordmark />
        <LangSwitch />
      </header>
      <section className="card-pad">
        <h1 className="h1">{t('login.title')}</h1>
        {state === 'sent' ? (
          <>
            <p className="lead">{t('login.sent', { email })}</p>
            {devLink && <a className="btn" href={devLink}>{t('login.devLink')}</a>}
            <button className="link" onClick={() => setState('idle')}>{t('login.again')}</button>
          </>
        ) : (
          <form onSubmit={submit} className="stack">
            <p className="lead">{t('login.body')}</p>
            <Field label={t('login.email')}>
              <input type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </Field>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn" disabled={state === 'sending'}>{state === 'sending' ? t('sending') : t('login.send')}</button>
          </form>
        )}
      </section>
    </main>
  );
}
