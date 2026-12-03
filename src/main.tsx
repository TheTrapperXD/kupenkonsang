import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import GameViewer from './pages/GameViewer';
import Results from './pages/Results';
import { aiEnabled } from './narration/client';
import { getStore } from './storage';
import { PrefsProvider, useT, useTheme } from './i18n';
// Thai font, self-hosted (bundled into /assets): no requests to Google Fonts or any other third party.
import '@fontsource-variable/noto-sans-thai';
import './styles.css';

// Dev-only avatar focus picker (#/dev/avatars). import.meta.env.DEV is replaced with `false` by `vite build`, so this
// lazy import is dead code there and the picker is not in the built site.
const FocusPicker = import.meta.env.DEV ? lazy(() => import('./dev/FocusPicker')) : null;

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { t } = useT();
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = t(next === 'light' ? 'toggle.toLight' : 'toggle.toDark');
  return (
    <button className="icon-toggle" onClick={() => setTheme(next)} aria-label={label} title={label}>
      <span aria-hidden>{theme === 'dark' ? '☀️' : '🌙'}</span>
    </button>
  );
}

function LangToggle() {
  const { t, lang, setLang } = useT();
  return (
    <div className="seg" role="group" aria-label={t('toggle.language')}>
      <button aria-pressed={lang === 'en'} aria-label={t('toggle.toEnglish')} title={t('toggle.toEnglish')} onClick={() => setLang('en')} lang="en">
        EN
      </button>
      <button aria-pressed={lang === 'th'} aria-label={t('toggle.toThai')} title={t('toggle.toThai')} onClick={() => setLang('th')} lang="th">
        ไทย
      </button>
    </div>
  );
}

function Shell() {
  const { t } = useT();
  return (
    <HashRouter>
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="brand-flame">🔥</span> {t('app.title')}
        </NavLink>
        <div className="topbar-meta">
          <span className={`pill ${aiEnabled() ? 'pill-on' : ''}`} title={t(aiEnabled() ? 'badge.aiHint' : 'badge.templateHint')}>
            {aiEnabled() ? t('badge.ai') : t('badge.template')}
          </span>
          <span className="pill" title={t('badge.storageHint')}>
            {getStore().kind === 'supabase' ? t('badge.supabase') : t('badge.local')}
          </span>
          <LangToggle />
          <ThemeToggle />
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/game" element={<GameViewer />} />
          <Route path="/results" element={<Results />} />
          {FocusPicker && (
            <Route
              path="/dev/avatars"
              element={
                <Suspense fallback={null}>
                  <FocusPicker />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
      <footer className="footer">{t(aiEnabled() ? 'app.footerAi' : 'app.footer')}</footer>
    </HashRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrefsProvider>
      <Shell />
    </PrefsProvider>
  </StrictMode>,
);
