import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const data = process.env.AXION_SKILL_DATA_DIR;
const handshake = process.env.AXION_SERVICE_HANDSHAKE;
const token = process.env.AXION_SERVICE_TOKEN;
const browserKey = process.env.AXION_SERVICE_BROWSER_KEY;
if (!data || !isAbsolute(data) || !handshake || !isAbsolute(handshake) || !token || !/^[a-f\d]{64}$/.test(browserKey ?? '')) {
  throw new Error('OpenFilm Studio must be started by the UserService runtime');
}
delete process.env.AXION_SERVICE_BROWSER_KEY;

for (const [name, folder] of Object.entries({
  OPENFILM_HOME: 'studio', OPENFILM_SHARED_HOME: 'shared', OPENFILM_LIBRARY: 'projects',
  OPENFILM_SAVED: 'saved', OPENFILM_EXPORTS: 'exports',
})) {
  const path = join(data, folder);
  await mkdir(path, { recursive: true, mode: 0o700 });
  process.env[name] = path;
}
process.env.OPENFILM_NO_BROWSER = '1';
process.env.OPENFILM_NO_UPDATE_CHECK = '1';

const modulePath = createRequire(import.meta.url).resolve('openfilm/server');
const { forwardedBrowserMount, startStudio } = await import(pathToFileURL(modulePath).href);
const publicBrowserPath = join(dirname(modulePath), 'public-browser.mjs');
const { authorizeBrowser } = await import(pathToFileURL(publicBrowserPath).href);
const studio = await startStudio({
  port: 0, advertise: true, stays: true, readinessToken: token, browserMount: forwardedBrowserMount,
  browserAccess: { key: browserKey, readinessToken: token },
  browserEditorDir: join(dirname(modulePath), '..', 'ui', 'dist', 'axion'),
  browserOwner: (request, mount) => authorizeBrowser(browserKey, request, mount),
});
const temporary = `${handshake}.${randomUUID()}.tmp`;
try {
  const loopback = (address) => {
    const url = new URL(address);
    url.hostname = '127.0.0.1';
    return url.origin;
  };
  await writeFile(temporary, JSON.stringify({
    pid: process.pid, token, endpoints: [
      { name: 'studio', url: studio.origin },
      { name: 'preview', url: loopback(studio.pagesOrigin) },
      { name: 'plugins', url: loopback(studio.pluginOrigin) },
    ],
  }), { flag: 'wx', mode: 0o600 });
  await rename(temporary, handshake);
} catch (error) {
  await rm(temporary, { force: true });
  await studio.close();
  throw error;
}

const stop = () => { void studio.close().catch(error => { console.error(error); process.exitCode = 1; }); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
