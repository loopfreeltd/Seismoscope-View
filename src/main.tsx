import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { I18nProvider, loadMessages } from './i18n';
import { getLocaleInfo } from './i18n/locales';
import { isMobileViewport, maybeRedirectToLocale, resolveBootLocale } from './i18n/boot';

/** Last-resort guard: a render failure must not blank the entire site. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[App] render error', error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#04070d',
            color: '#94a3b8',
            fontFamily: 'system-ui, sans-serif',
            fontSize: 13,
            letterSpacing: '0.04em',
          }}
        >
          Something went wrong — please reload the page.
        </div>
      );
    }
    return this.props.children;
  }
}

// Marks the bundle as executed so the boot diagnostic in index.html stops.
(window as unknown as { __appBooted?: boolean; __appBuild?: string }).__appBooted = true;
// Bumped to force a fresh content-hashed bundle after an asset-cache incident.
(window as unknown as { __appBooted?: boolean; __appBuild?: string }).__appBuild = '2026-12-12.1';

const rootEl = document.getElementById('root')!;

async function bootstrap() {
  // Mobile is English-only for now. Move language URLs back to the root so the
  // URL, server-rendered metadata and client UI never disagree.
  if (isMobileViewport() && window.location.pathname !== '/') {
    window.location.replace('/');
    return;
  }

  const bootLocale = resolveBootLocale();
  if (maybeRedirectToLocale(bootLocale)) return;

  let locale = bootLocale;
  try {
    await loadMessages(locale);
  } catch {
    // A missing/failed locale chunk under a language URL would leave metadata
    // and UI in different languages; send the visitor back to English.
    if (locale !== 'en') {
      window.location.replace('/');
      return;
    }
    locale = 'en';
  }

  const info = getLocaleInfo(locale);
  document.documentElement.lang = info.htmlLang;
  document.documentElement.dataset.locale = info.code;

  // Clear the static boot loader from index.html before React takes over the container.
  document.getElementById('boot-loader')?.remove();
  createRoot(rootEl).render(
    <I18nProvider locale={locale}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </I18nProvider>,
  );
}

void bootstrap();
