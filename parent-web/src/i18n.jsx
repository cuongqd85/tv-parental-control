import React, { createContext, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'tvguard_lang';

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'vi' || saved === 'en') return saved;
  } catch {}
  try {
    const nav = (navigator.language || 'vi').toLowerCase();
    return nav.startsWith('vi') ? 'vi' : 'en';
  } catch {
    return 'vi';
  }
}

const I18nContext = createContext({
  lang: 'vi',
  isEn: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (vi) => vi
});

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(detectInitialLang);

  const setLang = (next) => {
    const clean = next === 'en' ? 'en' : 'vi';
    setLangState(clean);
    try {
      localStorage.setItem(STORAGE_KEY, clean);
    } catch {}
  };

  const toggleLang = () => setLang(lang === 'vi' ? 'en' : 'vi');

  useEffect(() => {
    try {
      document.documentElement.lang = lang;
    } catch {}
  }, [lang]);

  const isEn = lang === 'en';
  const t = (vi, en) => (isEn ? (en ?? vi) : vi);

  return (
    <I18nContext.Provider value={{ lang, isEn, setLang, toggleLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
