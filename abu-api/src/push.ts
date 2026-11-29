/**
 * Notifications of new messages on phones and browsers (Web Push; owner's choice, 29 November 2026), with no other
 * vendor: a push goes to the browser's own push service (Google's for Chrome, Apple's for an iPhone's Home Screen
 * app), signed with SolfaScores' VAPID key. It carries nothing: the service worker (public/push-sw.js) asks the API
 * what's new (GET /api/chats/latest-unread), so no message passes through a push service and nothing needs encrypting.
 *
 * Keys: VAPID_PUBLIC_KEY (a var, given to the app to subscribe with) and VAPID_PRIVATE_JWK (a secret: the private key
 * as a JWK). Without them (tests, a local server), nothing is sent.
 */
const enc = new TextEncoder();

export function base64url(bytes: ArrayBuffer | Uint8Array | string): string {
  const b = typeof bytes === 'string' ? enc.encode(bytes) : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

let signingKey: { jwk: string; key: CryptoKey } | null = null;

/** The Authorization header for a push to `endpoint`: a JWT for its push service, signed with the VAPID key. */
export async function vapidHeader(privateJwk: string, publicKey: string, endpoint: string, now = Date.now()): Promise<string> {
  if (signingKey?.jwk !== privateJwk) {
    signingKey = { jwk: privateJwk, key: await crypto.subtle.importKey('jwk', JSON.parse(privateJwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  }
  const head = base64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = base64url(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://solfascores.com' }));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey.key, enc.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${base64url(signature)}, k=${publicKey}`;
}

/** Sends one push with nothing in it: 'gone' when the subscription has ended (the caller forgets it). */
export async function sendPush(env: Pick<Env, 'VAPID_PRIVATE_JWK' | 'VAPID_PUBLIC_KEY'>, endpoint: string): Promise<'sent' | 'gone' | 'failed'> {
  if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) return 'failed';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { TTL: '86400', Urgency: 'high', Authorization: await vapidHeader(env.VAPID_PRIVATE_JWK, env.VAPID_PUBLIC_KEY, endpoint), 'Content-Length': '0' },
    });
    if (res.status === 404 || res.status === 410) return 'gone';
    return res.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Push services this app sends to (a subscription naming any other address is refused). */
export function knownPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return (
      u.protocol === 'https:' &&
      /(^|\.)(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.microsoft\.com)$/.test(u.hostname)
    );
  } catch {
    return false;
  }
}
