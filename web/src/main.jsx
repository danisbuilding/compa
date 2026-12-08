import { createRoot } from 'react-dom/client';
import { useLang } from './i18n.js';
import './styles.css';

function LangSwitch({ lang, setLang, t }) {
  return (
    <div className="lang" role="group" aria-label="Language / Idioma">
      <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>{t('lang_en')}</button>
      <button aria-pressed={lang === 'es'} onClick={() => setLang('es')}>{t('lang_es')}</button>
    </div>
  );
}

function Home() {
  const { lang, setLang, t } = useLang('es');
  return (
    <main className="home">
      <header>
        <span className="wordmark">Compa</span>
        <LangSwitch lang={lang} setLang={setLang} t={t} />
      </header>
      <section>
        <p className="eyebrow">{t('soon')}</p>
        <h1>{t('tagline')}</h1>
        <p className="body">{t('body')}</p>
      </section>
      <footer>{t('footer')}</footer>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Home />);
