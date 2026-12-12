// @ts-check
import { readFileSync } from 'node:fs';
import { FILM_PAGE, pageFacts, pageFrame } from './pageframes.mjs';

const route = '/__film/managed-preview';
const moduleSource = readFileSync(new URL('./managed-preview.js', import.meta.url));
const document = `<!doctype html>
<meta charset="utf-8">
<style>
body{font:14px system-ui,sans-serif;color:#eee;background:#171717;margin:0;padding:16px}
main{display:grid;gap:12px;max-width:960px;margin:auto}
img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:black}
label{display:flex;align-items:center;gap:12px}
input{flex:1} [role=status]{margin:0} [hidden]{display:none}
</style>
<main><img hidden><label hidden><span></span><input type="range" min="0" step="1"><output></output></label><p role="status"></p></main>
<script type="module" data-axion-service-entry src="./managed-preview.mjs"></script>`;

/** The managed film view reuses the native renderer and its bounded page-frame cache.
 * @param {Parameters<NonNullable<import('openfilm/kernel/server/pages').PageSource['route']>>[0]} input
 * @param {Record<string, string>} headers
 */
export async function managedPreviewRoute({ root, base, plain, managed, req, res, query }, headers) {
  if (!managed || ![route, route + '.mjs', route + '/facts', route + '/frame'].includes(plain)) return false;
  const reply = (/** @type {number} */ status, /** @type {string} */ type, /** @type {string | Buffer} */ content) => {
    res.writeHead(status, { ...headers, 'cache-control': 'no-store', 'content-type': type });
    res.end(req.method === 'HEAD' ? undefined : content);
    return true;
  };
  if (plain === route) return reply(200, 'text/html; charset=utf-8', document);
  if (plain === route + '.mjs') return reply(200, 'text/javascript; charset=utf-8', moduleSource);
  if (req.method === 'HEAD') return reply(200, plain.endsWith('/frame') ? 'image/jpeg' : 'application/json', '');
  try {
    if (plain === route + '/facts') return reply(200, 'application/json', JSON.stringify(await pageFacts(root, base, FILM_PAGE)));
    const at = Number(query.get('ms'));
    if (!Number.isSafeInteger(at) || at < 0) return reply(400, 'text/plain', 'Invalid frame time');
    const picture = await pageFrame(root, base, FILM_PAGE, at, 960);
    return reply(200, 'image/jpeg', picture);
  } catch {
    return reply(422, 'text/plain', 'OpenFilm could not draw the project');
  }
}
