import { createContext } from 'react';

export const OptionalCookies = createContext(false);
export const consentKey = 'clever-dog-cookie-consent-v1';
export type CookieChoice = 'accepted' | 'rejected';

const measurementId = 'G-Y4344T600S';
const tagId = 'clever-dog-google-analytics';

export function setAnalyticsEnabled(enabled: boolean) {
  const analyticsWindow = window as Window & {
    'ga-disable-G-Y4344T600S'?: boolean;
    dataLayer?: IArguments[];
  };
  analyticsWindow['ga-disable-G-Y4344T600S'] = !enabled;

  if (!enabled) {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (name !== '_ga' && name !== '_ga_Y4344T600S') continue;
      const expired = `${name}=; Max-Age=0; Path=/`;
      document.cookie = expired;
      if (/(^|\.)cleverdog\.se$/.test(location.hostname)) {
        document.cookie = `${expired}; Domain=cleverdog.se`;
      }
    }
    return;
  }

  if (document.getElementById(tagId)) return;

  const dataLayer = analyticsWindow.dataLayer ??= [];
  const gtag: (...args: unknown[]) => void = function () {
    dataLayer.push(arguments);
  };
  gtag('js', new Date());
  gtag('config', measurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    custom_map: {
      custom_parameter_1: 'hunddagis',
      custom_parameter_2: 'staffanstorp',
    },
  });

  const script = document.createElement('script');
  script.id = tagId;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.appendChild(script);
}
