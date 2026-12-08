// Language: ?lang= wins, then the saved choice, then the sale's default (es for now).
// Every user-facing string lives in en.json / es.json — never inline copy in one language.
import { useEffect, useState } from 'react';
import en from './locales/en.json';
import es from './locales/es.json';

const dicts = { en, es };
const KEY = 'compa.lang';

function initialLang(fallback = 'es') {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'en' || fromUrl === 'es') return fromUrl;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'es') return saved;
  } catch {}
  return fallback;
}

export function useLang(fallback) {
  const [lang, setLangState] = useState(() => initialLang(fallback));
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = (next) => {
    try { localStorage.setItem(KEY, next); } catch {}
    document.cookie = `${KEY}=${next}; path=/; max-age=31536000; samesite=lax`;
    setLangState(next);
  };
  const t = (key) => dicts[lang][key] ?? dicts.en[key] ?? key;
  return { lang, setLang, t };
}
