import { createHmac, timingSafeEqual } from 'node:crypto';

/** @typedef {{origin: string, prefix: string}} PublicBrowserMount */

/**
 * Resolve the per-request browser mount supplied by the local reverse proxy.
 * This supplies addresses and the expected browser Origin; it grants no application access.
 * @param {BrowserRequest} request
 * @returns {PublicBrowserMount | null}
 */
export function forwardedBrowserMount(request) {
  const { 'x-forwarded-host': host, 'x-forwarded-proto': protocol, 'x-forwarded-prefix': prefix } = request.headers;
  if (typeof host !== 'string' || typeof prefix !== 'string' || (protocol !== 'https' && protocol !== 'http')) return null;
  if (!/^\/(?:[a-z\d_.~-]+\/)*[a-z\d_.~-]+$/i.test(prefix) || prefix.split('/').some(segment => segment === '.' || segment === '..')) return null;
  try {
    const url = new URL(`${protocol}://${host}`);
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
    if (url.host !== host || url.href !== `${url.origin}/` || (protocol === 'http' && !loopback)) return null;
    return { origin: url.origin, prefix };
  } catch {
    return null;
  }
}

/**
 * Authenticate an admitted browser request for one exact Studio endpoint and mount.
 * @param {string} key
 * @param {BrowserRequest} request
 * @param {PublicBrowserMount} mount
 * @param {string} endpoint
 */
export function authorizeBrowser(key, request, mount, endpoint = 'studio') {
  const proof = request.headers['x-axion-service-browser-proof'];
  const parts = typeof proof === 'string' && /^v1\.(\d{1,12})\.([a-f\d]{64})$/.exec(proof);
  if (!parts || !request.method || !request.url) return false;
  const [, expiry, signature] = parts;
  const now = Math.floor(Date.now() / 1000);
  if (Number(expiry) < now || Number(expiry) > now + 15) return false;
  const message = ['v1', expiry, endpoint, request.method, request.url, mount.origin, mount.prefix].join('\n');
  const digest = createHmac('sha256', key).update(message).digest();
  return timingSafeEqual(digest, Buffer.from(signature, 'hex'));
}

/** @typedef {Pick<import('node:http').IncomingMessage, 'method' | 'url' | 'headers'>} BrowserRequest */
/** @typedef {{ key: string, readinessToken: string }} ManagedBrowserAccess */
/** @typedef {{ readinessToken: string, verify: (request: BrowserRequest) => boolean | Promise<boolean> }} BrowserEndpointAdmission */

/**
 * Check both the public mount and the proof specific to this listener.
 * @param {BrowserRequest} request
 * @param {string} key
 * @param {string} endpoint
 */
export function verifyBrowserEndpoint(request, key, endpoint) {
  if (!request?.headers) return false;
  const mount = forwardedBrowserMount(request);
  return mount !== null && authorizeBrowser(key, request, mount, endpoint);
}

/**
 * Admit forwarded requests at a subsidiary Studio listener. Its native loopback
 * callers still use the original project and plugin grants.
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @param {BrowserEndpointAdmission | undefined} access
 * @returns {Promise<'native' | 'admitted' | 'answered'>}
 */
export async function admitBrowserEndpoint(request, response, access) {
  if (!access) return 'native';
  if (request.url === '/_browser_ready' && request.method === 'GET' &&
      request.headers['x-axion-service-token'] === access.readinessToken) {
    response.writeHead(204, { 'X-Axion-Service-Token': access.readinessToken }).end();
    return 'answered';
  }
  if (!request.headers['x-forwarded-prefix'] && !request.headers['x-axion-service-browser-proof']) return 'native';
  if (!(await access.verify(request))) {
    response.writeHead(401, { 'Cache-Control': 'no-store' }).end();
    return 'answered';
  }
  return 'admitted';
}
