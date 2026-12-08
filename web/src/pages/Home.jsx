import { useI18n } from '../i18n.jsx';
import { LangSwitch, Link, Wordmark } from '../lib.jsx';

export default function Home() {
  const { t } = useI18n();
  return (
    <main className="home">
      <header className="bar">
        <Wordmark />
        <LangSwitch />
      </header>
      <section className="home-hero">
        <h1>{t('home.title')}</h1>
        <p className="lead">{t('home.body')}</p>
        <div className="row gap">
          <Link className="btn" to="/seller/login">{t('home.cta')}</Link>
        </div>
        <ol className="home-steps">
          <li><strong>{t('home.s1')}</strong><span>{t('home.s1b')}</span></li>
          <li><strong>{t('home.s2')}</strong><span>{t('home.s2b')}</span></li>
          <li><strong>{t('home.s3')}</strong><span>{t('home.s3b')}</span></li>
        </ol>
      </section>
      <Footer />
    </main>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="foot">
      <span>{t('footer.made')}</span>
      <Link to="/privacidad">{t('footer.privacy')}</Link>
      <a href="https://github.com/danisbuilding/compa" target="_blank" rel="noreferrer">{t('footer.source')}</a>
    </footer>
  );
}
