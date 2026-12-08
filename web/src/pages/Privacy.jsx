import { useI18n } from '../i18n.jsx';
import { LangSwitch, Wordmark } from '../lib.jsx';

// Aviso de privacidad, both languages. Text lives in the locale files (privacy.*).
export default function Privacy() {
  const { t } = useI18n();
  const parts = ['who', 'what', 'why', 'share', 'keep', 'rights', 'contact'];
  return (
    <main className="narrow">
      <header className="bar">
        <Wordmark />
        <LangSwitch />
      </header>
      <article className="card-pad prose">
        <h1 className="h1">{t('privacy.title')}</h1>
        <p className="muted">{t('privacy.updated')}</p>
        {parts.map((p) => (
          <section key={p}>
            <h2>{t(`privacy.${p}.h`)}</h2>
            <p>{t(`privacy.${p}.p`)}</p>
          </section>
        ))}
      </article>
    </main>
  );
}
