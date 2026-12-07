import { App } from '@capacitor/app';
import { isNativeApp } from './platform';

// Native URLs carry the first route segment as the host, not the pathname.
// Only handle routes that we deliberately expose to external apps.
export function nativeRoute(raw: string): { path: string; reload: boolean } | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'cleverdog:' || url.username || url.password || url.port) return null;
    const path = url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname;
    if (path === '/login/accept-invite') {
      // Supabase consumes the callback parameters during initialization. A
      // router-only navigation would leave the already-initialized client idle.
      return { path: `${path}${url.search}${url.hash}`, reload: true };
    }
    if (path === '/kund' || /^\/kund\/hund\/[\w-]+$/.test(path)) {
      return { path: `${path}${url.search}`, reload: false };
    }
  } catch { /* Ignore malformed external links. */ }
  return null;
}

export function initDeepLinks(navigate: (path: string) => void): () => void {
  if (!isNativeApp()) return () => {};
  let disposed = false;
  let receivedLiveUrl = false;
  const handle = (url: string) => {
    if (disposed) return;
    const route = nativeRoute(url);
    if (!route) return;
    if (route.reload) {
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (current !== route.path) window.location.replace(route.path);
    } else {
      navigate(route.path);
    }
  };
  const listener = App.addListener('appUrlOpen', ({ url }) => {
    receivedLiveUrl = true;
    if (nativeRoute(url)?.reload) window.sessionStorage.setItem('cleverdog:initial-auth-link-handled', '1');
    handle(url);
  });
  void listener
    .then(() => App.getLaunchUrl())
    .then((launch) => {
      if (disposed || !launch?.url || receivedLiveUrl) return;
      // A callback reloads the WebView, but Capacitor can still return the
      // original launch URL. Do not replay a one-time Supabase token on reload.
      if (nativeRoute(launch.url)?.reload) {
        const handled = 'cleverdog:initial-auth-link-handled';
        if (window.sessionStorage.getItem(handled)) return;
        window.sessionStorage.setItem(handled, '1');
      }
      handle(launch.url);
    })
    .catch(() => { /* An unavailable bridge must not prevent startup. */ });
  return () => {
    disposed = true;
    void listener.then((subscription) => subscription.remove()).catch(() => {});
  };
}
