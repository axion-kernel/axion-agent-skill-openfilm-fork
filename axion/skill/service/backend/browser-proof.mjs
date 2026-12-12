import { createHmac, timingSafeEqual } from 'node:crypto';

/** Authenticate the workspace owner for the Studio endpoint after Portal admits the browser. */
export function authorizeBrowser(key, request, mount) {
  const proof = request.headers['x-axion-service-browser-proof'];
  const parts = typeof proof === 'string' && /^v1\.(\d{1,12})\.([a-f\d]{64})$/.exec(proof);
  if (!parts || !request.method || !request.url) return false;
  const [, expiry, signature] = parts;
  const now = Math.floor(Date.now() / 1000);
  if (Number(expiry) < now || Number(expiry) > now + 15) return false;
  const message = ['v1', expiry, 'studio', request.method, request.url, mount.origin, mount.prefix].join('\n');
  const digest = createHmac('sha256', key).update(message).digest();
  return timingSafeEqual(digest, Buffer.from(signature, 'hex'));
}
