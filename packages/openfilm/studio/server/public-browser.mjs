/** @typedef {{origin: string, prefix: string}} PublicBrowserMount */

/**
 * Resolve the per-request browser mount supplied by the local reverse proxy.
 * This supplies addresses and the expected browser Origin; it grants no application access.
 * @param {import('node:http').IncomingMessage} request
 * @returns {PublicBrowserMount | null}
 */
export function forwardedBrowserMount(request) {
  const { 'x-forwarded-host': host, 'x-forwarded-proto': protocol, 'x-forwarded-prefix': prefix } = request.headers;
  if (typeof host !== 'string' || typeof prefix !== 'string' || (protocol !== 'https' && protocol !== 'http')) return null;
  if (!/^\/(?:[a-z\d_.~-]+\/)*[a-z\d_.~-]+$/i.test(prefix) || prefix.split('/').some(segment => segment === '.' || segment === '..')) return null;
  try {
    const url = new URL(`${protocol}://${host}`);
    if (url.host !== host || url.href !== `${url.origin}/` || (protocol === 'http' && !url.hostname.endsWith('.localhost'))) return null;
    return { origin: url.origin, prefix };
  } catch {
    return null;
  }
}
