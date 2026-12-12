// @ts-check
import { createReadStream, readFileSync } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { FILM_PAGE, pageFacts, pageFrame } from './pageframes.mjs';
import { renderPreviewSegment } from './preview-cache.mjs';

const route = '/__film/managed-preview';
const fps = 30;
const segmentFrames = 4 * fps;
const active = new Set();
const locales = { en: 'en', zh: 'zh-CN', es: 'es', ja: 'ja', ko: 'ko' };
const translations = Object.fromEntries(Object.entries(locales).map(([language, locale]) => {
  const dictionary = readFileSync(new URL(`../i18n/${locale}.json`, import.meta.url), 'utf8');
  return [language, JSON.parse(dictionary).managedPreview];
}));
const script = readFileSync(new URL('./managed-preview.js', import.meta.url), 'utf8');
const moduleSource = `const translations = ${JSON.stringify(translations)};
${script}`;
const document = `<!doctype html>
<meta charset="utf-8">
<style>
body{font:14px system-ui,sans-serif;color:#eee;background:#171717;margin:0;padding:16px}
main{display:grid;gap:12px;max-width:960px;margin:auto}
img,video{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:black}
label{display:flex;align-items:center;gap:12px}
button{justify-self:start} input{flex:1} [role=status]{margin:0} [hidden]{display:none}
</style>
<main><img hidden><video controls hidden></video><button type="button" hidden></button><label hidden><span></span><input type="range" min="0" step="1"><output></output></label><p role="status"></p></main>
<script type="module" data-axion-service-entry src="./managed-preview.mjs"></script>`;

/** The managed film view reuses the native renderer and its bounded page-frame cache.
 * @param {Parameters<NonNullable<import('openfilm/kernel/server/pages').PageSource['route']>>[0]} input
 * @param {Record<string, string>} headers
 */
export async function managedPreviewRoute({ root, base, plain, managed, req, res, query }, headers) {
  if (!managed || ![route, route + '.mjs', route + '/facts', route + '/frame', route + '/playback'].includes(plain)) return false;
  const reply = (/** @type {number} */ status, /** @type {string} */ type, /** @type {string | Buffer} */ content) => {
    res.writeHead(status, { ...headers, 'cache-control': 'no-store', 'content-type': type });
    res.end(req.method === 'HEAD' ? undefined : content);
    return true;
  };
  if (plain === route) return reply(200, 'text/html; charset=utf-8', document);
  if (plain === route + '.mjs') return reply(200, 'text/javascript; charset=utf-8', moduleSource);
  if (req.method === 'HEAD') {
    const type = plain.endsWith('/frame') ? 'image/jpeg' : plain.endsWith('/playback') ? 'video/mp4' : 'application/json';
    return reply(200, type, '');
  }
  try {
    if (plain === route + '/facts') {
      const facts = await pageFacts(root, base, FILM_PAGE);
      return reply(200, 'application/json', JSON.stringify({ ...facts, fps, segmentFrames }));
    }
    if (plain === route + '/playback') {
      const frame = Number(query.get('frame'));
      const facts = await pageFacts(root, base, FILM_PAGE);
      const duration = 'duration' in facts && typeof facts.duration === 'number' ? facts.duration : 0;
      const end = Number.isFinite(duration) ? Math.round(duration * fps) : 0;
      if (!query.has('frame') || !Number.isSafeInteger(frame) || frame < 0 || frame >= end) {
        return reply(416, 'text/plain', 'Invalid playback frame');
      }
      if (res.destroyed) return true;
      if (active.has(root) || active.size >= 2) return reply(429, 'text/plain', 'Preview renderer busy');
      const stop = new AbortController();
      active.add(root);
      const cancel = () => stop.abort();
      res.once('close', cancel);
      let scratch;
      try {
        let video;
        try {
          scratch = await mkdtemp(join(tmpdir(), 'openfilm-sidebar-preview-'));
          video = join(scratch, 'preview.mp4');
          await renderPreviewSegment(root, frame / fps, Math.min(end, frame + segmentFrames) / fps,
            fps, 540, video, stop.signal, () => {}, { audio: true });
        } finally {
          active.delete(root);
        }
        if (res.destroyed) return true;
        res.writeHead(200, { ...headers, 'cache-control': 'no-store', 'content-type': 'video/mp4',
          'content-length': (await stat(video)).size });
        await pipeline(createReadStream(video), res);
        return true;
      } finally {
        res.off('close', cancel);
        if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
      }
    }
    const at = Number(query.get('ms'));
    if (!Number.isSafeInteger(at) || at < 0) return reply(400, 'text/plain', 'Invalid frame time');
    const picture = await pageFrame(root, base, FILM_PAGE, at, 960);
    return reply(200, 'image/jpeg', picture);
  } catch {
    if (res.headersSent || res.destroyed) return true;
    return reply(422, 'text/plain', 'OpenFilm could not draw the project');
  }
}
