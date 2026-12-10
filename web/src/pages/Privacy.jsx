import { useI18n } from '../i18n.jsx';
import { LangSwitch, Wordmark } from '../lib.jsx';
import { Footer } from './Home.jsx';

// Legal pages, both languages. Text lives in the locale files (privacy.*, terms.*).
function Legal({ prefix, parts }) {
  const { t } = useI18n();
  return (
    <main className="narrow">
      <header className="bar">
        <Wordmark />
        <LangSwitch />
      </header>
      <article className="card-pad prose">
        <h1 className="h1">{t(`${prefix}.title`)}</h1>
        <p className="muted">{t(`${prefix}.updated`)}</p>
        {parts.map((p) => (
          <section key={p}>
            <h2>{t(`${prefix}.${p}.h`)}</h2>
            <p>{t(`${prefix}.${p}.p`)}</p>
          </section>
        ))}
      </article>
      <Footer />
    </main>
  );
}

export default function Privacy() {
  return <Legal prefix="privacy" parts={['who', 'what', 'why', 'stats', 'share', 'keep', 'rights', 'contact']} />;
}

export function Terms() {
  return <Legal prefix="terms" parts={['agree', 'who', 'role', 'sell', 'buy', 'pay', 'content', 'use', 'end', 'ip', 'liab', 'law', 'changes', 'contact']} />;
}
