// Email-link sign-in as a card: a window over the homepage ("Create your catalog",
// "Sign in"), and the same card on its own at /seller/login.
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { api, errorText, Icon, Link } from '../lib.jsx';

export const signInPhoto = (id, w = 900) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;

export function SignInCard({ mode = 'create', photo, error: initialError = '', onClose }) {
  const { t, lang } = useI18n();
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState(initialError);
  const [devLink, setDevLink] = useState('');
  const create = mode === 'create';

  async function submit(e) {
    e.preventDefault();
    setState('sending');
    setError('');
    try {
      const r = await api('/api/auth/request', { method: 'POST', body: { email: email.trim(), lang } });
      if (r.devLink) setDevLink(r.devLink);
      setState('sent');
    } catch (err) {
      setError(errorText(t, err));
      setState('idle');
    }
  }

  return (
    <div className="signin-card">
      <div className="signin-photo">
        {photo && <img src={photo} alt="" />}
        {onClose && (
          <button type="button" className="signin-close" aria-label={t('close')} onClick={onClose}><Icon name="close" size={18} /></button>
        )}
      </div>
      <div className="signin-body">
        {state === 'sent' ? (
          <div className="signin-sent" aria-live="polite">
            <span className="signin-mark"><Icon name="mail" size={22} /></span>
            <h2>{t('signin.sentTitle')}</h2>
            <p>{t('signin.sentBody', { email: email.trim() })}</p>
            {devLink && <a className="btn wide" href={devLink}>{t('login.devLink')}</a>}
            <button type="button" className="signin-again" onClick={() => setState('idle')}>{t('login.again')}</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h2>{create ? t('signin.createTitle') : t('signin.title')}</h2>
            <p>{create ? t('signin.createBody') : t('signin.body')}</p>
            <label className="signin-field">
              <span>{t('login.email')}</span>
              <input
                type="email" required autoComplete="email" inputMode="email" autoFocus
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
              />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn wide" disabled={state === 'sending'}>{state === 'sending' ? t('sending') : t('login.send')}</button>
            <p className="signin-fine">
              {t('signin.agreeA')} <Link to="/terminos">{t('footer.terms')}</Link>{t('signin.agreeB')}<Link to="/privacidad">{t('privacy.title')}</Link>.
            </p>
            {create && <p className="signin-fine">{t('signin.already')}</p>}
          </form>
        )}
      </div>
    </div>
  );
}

// The card as a window over the page.
export function SignInWindow({ mode, photo, onClose }) {
  const { t } = useI18n();
  const ref = useRef();
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, []);
  return (
    <div className="signin-wrap" role="dialog" aria-modal="true" aria-label={mode === 'create' ? t('signin.createTitle') : t('signin.title')} ref={ref}>
      <div className="signin-scrim" onClick={onClose} />
      <SignInCard mode={mode} photo={photo} onClose={onClose} />
    </div>
  );
}
