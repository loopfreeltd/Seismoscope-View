import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { I18nProvider, loadMessages, translate } from './i18n';
import { getLocaleInfo } from './i18n/locales';
import {
  clearAutoLocaleFallback,
  forgetManualLocaleIf,
  isMobileViewport,
  markAutoLocaleFallback,
  maybeRedirectToLocale,
  resolveBootLocale,
} from './i18n/boot';

/** Last-resort guard: a render failure must not blank the entire site. */
class ErrorBoundary extends Component<
  { children: ReactNode; locale: string },
  { failed: boolean }
> {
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
          {translate(this.props.locale, 'Something went wrong — please reload the page.')}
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
    window.location.replace('/' + window.location.search + window.location.hash);
    return;
  }

  const bootLocale = resolveBootLocale();
  if (maybeRedirectToLocale(bootLocale)) return;

  let locale = bootLocale;
  try {
    await loadMessages(locale);
    // A real locale load working again means automatic detection can resume.
    if (locale !== 'en') clearAutoLocaleFallback();
  } catch {
    // A missing/failed locale chunk under a language URL would leave metadata
    // and UI in different languages. Fall back to English in place and rewrite
    // the URL to the root — no reload, so this cannot loop even when the
    // fallback flag cannot be stored.
    if (locale !== 'en') {
      forgetManualLocaleIf(locale);
      markAutoLocaleFallback();
      if (window.location.pathname !== '/') {
        window.history.replaceState(
          null,
          '',
          '/' + window.location.search + window.location.hash,
        );
      }
      locale = 'en';
    }
  }

  const info = getLocaleInfo(locale);
  document.documentElement.lang = info.htmlLang;

  // Clear the static boot loader from index.html before React takes over the container.
  document.getElementById('boot-loader')?.remove();
  createRoot(rootEl).render(
    <I18nProvider locale={locale}>
      <ErrorBoundary locale={locale}>
        <App />
      </ErrorBoundary>
    </I18nProvider>,
  );
}

void bootstrap();
