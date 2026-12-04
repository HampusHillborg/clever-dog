import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { consentKey, OptionalCookies, setAnalyticsEnabled, type CookieChoice } from '../lib/cookieConsent';

function readChoice(): CookieChoice | null {
  try {
    const value = window.localStorage.getItem(consentKey);
    return value === 'accepted' || value === 'rejected' ? value : null;
  } catch {
    return null;
  }
}

export default function CookieConsent({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<CookieChoice | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const banner = useRef<HTMLElement>(null);

  useEffect(() => {
    const saved = readChoice();
    setAnalyticsEnabled(saved === 'accepted');
    setChoice(saved);
    setShowBanner(saved === null);

    function syncChoice(event: StorageEvent) {
      if (event.key !== consentKey && event.key !== null) return;
      const updated = readChoice();
      setAnalyticsEnabled(updated === 'accepted');
      setChoice(updated);
      setShowBanner(updated === null);
    }

    window.addEventListener('storage', syncChoice);
    return () => window.removeEventListener('storage', syncChoice);
  }, []);

  useEffect(() => {
    if (showBanner) banner.current?.focus({ preventScroll: true });
  }, [showBanner]);

  function saveChoice(value: CookieChoice) {
    setAnalyticsEnabled(value === 'accepted');
    try {
      window.localStorage.setItem(consentKey, value);
    } catch {
      // The choice still applies on this page when browser storage is unavailable.
    }
    setChoice(value);
    setShowBanner(false);
  }

  return (
    <OptionalCookies.Provider value={choice === 'accepted'}>
      {children}
      <div className="bg-white px-4 py-3 text-center text-sm text-gray-700">
        <button type="button" className="underline underline-offset-4" onClick={() => setShowBanner(true)}>
          {t('cookies.settings')}
        </button>
      </div>
      {showBanner && (
        <section
          ref={banner}
          tabIndex={-1}
          aria-labelledby="cookie-banner-title"
          className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-h-[85vh] max-w-2xl overflow-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-xl sm:p-6"
        >
          <h2 id="cookie-banner-title" className="text-xl font-bold">{t('cookies.title')}</h2>
          <p className="mt-2 text-sm leading-relaxed">{t('cookies.description')}</p>
          <Link to="/integritetspolicy" onClick={() => setShowBanner(false)} className="mt-2 inline-block text-sm underline underline-offset-4">
            {t('cookies.learnMore')}
          </Link>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => saveChoice('rejected')} className="flex-1 rounded-lg border border-gray-800 px-4 py-2 text-sm font-semibold hover:bg-gray-100">
              {t('cookies.reject')}
            </button>
            <button type="button" onClick={() => saveChoice('accepted')} className="flex-1 rounded-lg border border-gray-800 px-4 py-2 text-sm font-semibold hover:bg-gray-100">
              {t('cookies.accept')}
            </button>
          </div>
        </section>
      )}
    </OptionalCookies.Provider>
  );
}
