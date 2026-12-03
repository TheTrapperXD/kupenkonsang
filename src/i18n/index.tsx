import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MsgKey } from './en';
import { isLang, translate, type Lang } from './core';

export * from './core';
export type { MsgKey } from './en';

type Theme = 'dark' | 'light';

const LS_LANG = 'kk-lang';
const LS_THEME = 'kk-theme';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode etc. */
  }
}

function systemTheme(): Theme {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** index.html sets data-theme before first paint; start from whatever it chose. */
function initialTheme(): Theme {
  const stored = read(LS_THEME);
  if (stored === 'light' || stored === 'dark') return stored;
  const attr = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null;
  return attr === 'light' || attr === 'dark' ? attr : systemTheme();
}

function initialLang(): Lang {
  const stored = read(LS_LANG);
  return isLang(stored) ? stored : 'en';
}

interface Prefs {
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
}

const PrefsContext = createContext<Prefs | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [theme, setThemeState] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Until the user picks a theme, follow the system setting live.
  useEffect(() => {
    if (read(LS_THEME)) return;
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mq) return;
    const onChange = () => {
      if (!read(LS_THEME)) setThemeState(mq.matches ? 'light' : 'dark');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setLang = useCallback((l: Lang) => {
    write(LS_LANG, l);
    setLangState(l);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    write(LS_THEME, t);
    setThemeState(t);
  }, []);

  const value = useMemo(() => ({ lang, setLang, theme, setTheme }), [lang, setLang, theme, setTheme]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

function usePrefs(): Prefs {
  const p = useContext(PrefsContext);
  if (!p) throw new Error('PrefsProvider missing');
  return p;
}

/** Translation hook: `const { t, lang } = useT(); t('dash.title')`. */
export function useT() {
  const { lang, setLang } = usePrefs();
  const t = useCallback((key: MsgKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
  return { t, lang, setLang };
}

export function useTheme() {
  const { theme, setTheme } = usePrefs();
  return { theme, setTheme };
}
