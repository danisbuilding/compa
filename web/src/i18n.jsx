// Language for the whole app. A choice the person makes (EN/ES switch) is saved and
// sticks across pages and visits; otherwise a page can offer its default (a sale's
// starting language, a seller's UI language). Every string lives in locales/en.json + es.json.
import { createContext, useContext, useEffect, useState } from 'react';
import en from './locales/en.json';
import es from './locales/es.json';

const dicts = { en, es };
const KEY = 'compa.lang';
const Ctx = createContext(null);

function stored() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'en' || fromUrl === 'es') return fromUrl;
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'en' || s === 'es') return s;
  } catch {}
  return null;
}

export function LangProvider({ children }) {
  const [chosen, setChosen] = useState(stored);
  const [fallback, setFallback] = useState('en');
  const lang = chosen || fallback;
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = (next) => {
    try { localStorage.setItem(KEY, next); } catch {}
    document.cookie = `${KEY}=${next}; path=/; max-age=31536000; samesite=lax`;
    setChosen(next);
  };
  const t = (key, vars) => {
    let s = dicts[lang][key] ?? dicts.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
    return s;
  };
  // Show a language now without saving it as the person's choice.
  const showLang = (next) => setChosen(next);
  return <Ctx.Provider value={{ lang, setLang, showLang, t, chosen: !!chosen, setFallback }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);

// A page's default language, used only when the person hasn't picked one.
export function useDefaultLang(def) {
  const { setFallback } = useI18n();
  useEffect(() => {
    if (def === 'en' || def === 'es') setFallback(def);
  }, [def]);
}

// Pick the field in the current language, falling back to the other.
export const pick = (obj, field, lang) => (lang === 'es' ? obj[`${field}_es`] || obj[`${field}_en`] : obj[`${field}_en`] || obj[`${field}_es`]) || '';

// Pages that always open in one language (the homepage opens in English), unless the
// link itself asks for a language with ?lang=.
export function useStartLang(start) {
  const { showLang } = useI18n();
  useEffect(() => {
    if (!new URLSearchParams(location.search).get('lang')) showLang(start);
  }, []);
}
