export type ActivationKind = 'invite' | 'recovery';
export type ActivationDestination = 'staff' | 'customer';
export type ActivationLink =
  | { kind: ActivationKind; tokenHash: string }
  | { kind: ActivationKind; accessToken: string; refreshToken: string };

export const ACCEPT_INVITE_PATH = '/login/accept-invite';

export function parseActivationLink(search: string, hash: string): ActivationLink | null {
  const params = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  if ([params, fragment].some(p => p.has('error') || p.has('error_code'))) return null;
  const type = fragment.get('type') ?? params.get('type');
  if (type !== 'invite' && type !== 'recovery') return null;
  const tokenHash = fragment.get('token_hash') ?? params.get('token_hash');
  const accessToken = fragment.get('access_token');
  const refreshToken = fragment.get('refresh_token');
  if (tokenHash && tokenHash.length < 1024 && !accessToken && !refreshToken) return { kind: type, tokenHash };
  if (!tokenHash && accessToken && refreshToken && accessToken.length < 8192 && refreshToken.length < 1024) {
    return { kind: type, accessToken, refreshToken };
  }
  return null;
}

export function inviteDeepLinkPath(raw: string): string | null {
  try {
    const url = new URL(raw);
    const custom = url.protocol === 'cleverdog:';
    if (url.username || url.password || url.port || (!custom && (url.protocol !== 'https:' ||
      !['cleverdog.se', 'www.cleverdog.se'].includes(url.hostname)))) return null;
    const path = custom && url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname;
    if (path === ACCEPT_INVITE_PATH) return `${path}${url.search}${url.hash}`;
    return path === '/kund' || path === '/kund/' ? '/kund' : null;
  } catch {
    return null;
  }
}
