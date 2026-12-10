import { useI18n, useStartLang } from '../i18n.jsx';
import { LangSwitch, Link, useLocation } from '../lib.jsx';
import { SignInCard, signInPhoto } from './SignIn.jsx';

// /seller/login: the sign-in card over a photo (expired links and signed-out sellers land here).
export default function Login() {
  const { t } = useI18n();
  const { query } = useLocation();
  useStartLang('en');
  return (
    <main className="signin-page">
      <img className="signin-bg" src={signInPhoto('1775029676739-86443af4010d', 1600)} alt="" />
      <header className="hero-top">
        <Link to="/" className="wordmark">Tamero</Link>
        <div className="glass"><LangSwitch /></div>
      </header>
      <SignInCard mode="signin" photo={signInPhoto('1795640010496-c8c895835118')} error={query.get('expired') ? t('login.expired') : ''} />
    </main>
  );
}
