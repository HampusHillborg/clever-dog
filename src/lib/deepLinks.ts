import { App } from '@capacitor/app';
import { isNativeApp } from './platform';
import { inviteDeepLinkPath } from './accountActivation';

export const initDeepLinks = (navigate: (path: string) => void) => {
  if (!isNativeApp()) return;
  let active = true;
  let last: string | null = null;
  const open = (url: string) => {
    const path = inviteDeepLinkPath(url);
    if (!active || !path || path === last) return;
    last = path;
    navigate(path);
  };
  const listener = App.addListener('appUrlOpen', ({ url }) => open(url));
  void App.getLaunchUrl().then(result => { if (!last && result?.url) open(result.url); }).catch(() => {});
  return () => {
    active = false;
    void listener.then(handle => handle.remove()).catch(() => {});
    last = null;
  };
};
