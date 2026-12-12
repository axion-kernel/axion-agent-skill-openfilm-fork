import { strict as assert } from 'node:assert';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { authorizeBrowser, forwardedBrowserMount } from './public-browser.mjs';
import { startPluginPages } from './plugin-pages.mjs';

const prefix = '/d/test-device-1/api/v1/userservices/mount-1/studio';
const publicHost = 'relay.example.test';
const origin = `https://${publicHost}`;
const forwarded = {
  'x-forwarded-host': publicHost,
  'x-forwarded-prefix': prefix,
  'x-forwarded-proto': 'https',
};

test('accepts standard HTTPS Portal and local loopback mounts', () => {
  assert.deepEqual(forwardedBrowserMount({ headers: forwarded }), { origin, prefix });
  for (const host of ['localhost:9150', '127.0.0.1:9150', '[::1]:9150']) {
    assert.deepEqual(forwardedBrowserMount({
      headers: { ...forwarded, 'x-forwarded-host': host, 'x-forwarded-proto': 'http' },
    }), { origin: `http://${host}`, prefix });
  }
  for (const [header, value] of [
    ['x-forwarded-host', 'another.test/path'],
    ['x-forwarded-host', 'one.test, two.test'],
    ['x-forwarded-host', 'other.test@studio.example.test'],
    ['x-forwarded-prefix', '/app/..'],
    ['x-forwarded-prefix', '/app/%2e%2e'],
    ['x-forwarded-prefix', '/app/"><script>'],
    ['x-forwarded-proto', 'http'],
  ]) {
    assert.equal(forwardedBrowserMount({ headers: { ...forwarded, [header]: value } }), null);
  }
});

test('Studio accepts mounted and native sessions with their own browser origin', async () => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-public-browser-'));
  Object.assign(process.env, {
    OPENFILM_HOME: join(root, 'home'),
    OPENFILM_SHARED_HOME: join(root, 'shared'),
    OPENFILM_LIBRARY: join(root, 'library'),
    OPENFILM_NO_UPDATE_CHECK: '1',
  });
  const editorDir = join(root, 'editor');
  await mkdir(join(editorDir, 'assets'), { recursive: true });
  await writeFile(join(editorDir, 'index.html'), '<html><head></head><body>Studio</body></html>');
  await writeFile(join(editorDir, 'assets', 'entry.js'), 'export {};');
  const { startStudio } = await import('./server.mjs');
  const key = randomUUID();
  const browserKey = randomBytes(32).toString('hex');
  const readinessToken = randomUUID();
  const studio = await startStudio({
    browserAccess: { key: browserKey, readinessToken },
    port: 0, key, editorDir, readinessToken, browserMount: forwardedBrowserMount,
    browserOwner: (request, mount) => authorizeBrowser(browserKey, request, mount),
  });
  try {
    const editor = await fetch(studio.origin, { headers: forwarded });
    assert.equal(editor.status, 200);
    assert.ok((await editor.text()).includes(`<base href="${prefix}/">`));
    assert.equal((await fetch(`${studio.origin}/assets/entry.js`, { headers: forwarded })).status, 200);
    assert.equal((await fetch(`${studio.origin}/_studio_ready`)).status, 404);
    assert.equal((await fetch(`${studio.origin}/_studio_ready`, {
      headers: { 'x-axion-service-token': readinessToken },
    })).status, 204);

    for (const [name, address] of [['preview', studio.pagesOrigin], ['plugins', studio.pluginOrigin]]) {
      const endpoint = new URL(address);
      endpoint.hostname = '127.0.0.1';
      assert.equal((await fetch(new URL('/_browser_ready', endpoint), {
        headers: { 'x-axion-service-token': readinessToken },
      })).status, 204);
      const missing = '/invalid-resource?clip=%32';
      assert.equal((await fetch(new URL(missing, endpoint), { headers: forwarded })).status, 401);
      assert.equal((await fetch(new URL(missing, endpoint), {
        headers: { ...forwarded, ...browserProof(browserKey, missing) },
      })).status, 401);
      assert.equal((await fetch(new URL(missing, endpoint), {
        headers: { ...forwarded, ...browserProof(browserKey, missing, 10, name) },
      })).status, 404);
    }

    const to = '/projects/demo';
    const open = new URL('/open', studio.origin);
    open.search = new URLSearchParams({ key, to }).toString();
    const publicSignIn = await fetch(open, { redirect: 'manual', headers: forwarded });
    assert.equal(publicSignIn.status, 302);
    assert.equal(publicSignIn.headers.get('location'), `${origin}${prefix}/#${to}`);
    const cookies = publicSignIn.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    for (const cookie of cookies) assert.ok(cookie.includes(`Path=${prefix}/;`));
    const authorization = { ...forwarded, Cookie: cookies[0].split(';', 1)[0], Origin: origin };
    assert.equal((await fetch(`${studio.origin}/api/version`, { headers: forwarded })).status, 401);
    const versionPath = '/api/version?check=%32';
    const managed = { ...forwarded, Origin: origin, ...browserProof(browserKey, versionPath) };
    assert.equal((await fetch(new URL(versionPath, studio.origin), { headers: managed })).status, 200);
    assert.equal((await fetch(new URL('/api/version?check=2', studio.origin), { headers: managed })).status, 401);
    assert.equal((await fetch(new URL(versionPath, studio.origin), {
      headers: { ...managed, ...browserProof(key, versionPath) },
    })).status, 401);
    assert.equal((await fetch(new URL(versionPath, studio.origin), {
      headers: { ...managed, ...browserProof(browserKey, versionPath, -1) },
    })).status, 401);
    assert.equal((await fetch(new URL(versionPath, studio.origin), {
      headers: { ...managed, 'x-forwarded-prefix': '/different' },
    })).status, 401);
    assert.equal((await fetch(`${studio.origin}/api/version`, { headers: authorization })).status, 200);
    assert.equal((await fetch(`${studio.origin}/api/unrecognized`, {
      method: 'POST', headers: { ...authorization, Origin: 'https://another.test' },
    })).status, 403);
    assert.equal(await upgradeStatus(studio.origin, authorization), 101);
    assert.equal(await upgradeStatus(studio.origin, { ...authorization, Origin: 'https://another.test' }), 401);
    const managedUpgrade = { ...forwarded, Origin: origin, ...browserProof(browserKey, '/api/events') };
    assert.equal(await upgradeStatus(studio.origin, managedUpgrade), 101);
    assert.equal(await upgradeStatus(studio.origin, { ...managedUpgrade, Origin: 'https://another.test' }), 401);

    const nativeSignIn = await fetch(open, { redirect: 'manual' });
    const nativeRoute = new URL(nativeSignIn.headers.get('location'), studio.origin);
    assert.equal(nativeRoute.pathname, to);
    assert.equal(nativeRoute.searchParams.get('key'), key);
    assert.match(await (await fetch(nativeRoute)).text(), /<base href="\/">/);
  } finally {
    await studio.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('a managed plugin request still requires the application write grant', async () => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-plugin-browser-'));
  const project = join(root, 'project');
  const plugin = join(root, 'plugin');
  const browserKey = randomBytes(32).toString('hex');
  await mkdir(project);
  await mkdir(plugin);
  let allowed = false;
  const listener = await startPluginPages({
    port: 0, secret: randomUUID(), mayWrite: () => allowed,
    browserAccess: { key: browserKey, readinessToken: randomUUID() },
  });
  try {
    const grant = listener.surface({ uid: 'fixture/plugin', source: 'own', folder: plugin, page: 'index.html',
      writes: { patterns: ['allowed.txt'] } }, { id: 'fixture', path: project }).project;
    const put = async (name, endpoint = 'plugins') => {
      const url = new URL(name, grant);
      url.hostname = '127.0.0.1';
      return fetch(url, {
        method: 'PUT', body: 'approved write', headers: {
          ...forwarded, Origin: origin, ...browserProof(browserKey, url.pathname, 10, endpoint, 'PUT'),
        },
      });
    };
    assert.equal((await put('allowed.txt')).status, 403);
    allowed = true;
    assert.equal((await put('allowed.txt', 'preview')).status, 401);
    assert.equal((await put('other.txt')).status, 403);
    assert.equal((await put('allowed.txt')).status, 201);
  } finally {
    await listener.close();
    await rm(root, { recursive: true, force: true });
  }
});

function browserProof(key, path, validFor = 10, endpoint = 'studio', method = 'GET') {
  const expiry = Math.floor(Date.now() / 1000) + validFor;
  const input = ['v1', expiry, endpoint, method, path, origin, prefix].join('\n');
  const signature = createHmac('sha256', key).update(input).digest('hex');
  return { 'x-axion-service-browser-proof': `v1.${expiry}.${signature}` };
}

function upgradeStatus(studio, headers) {
  return new Promise((resolve, reject) => {
    const req = request(new URL('/api/events', studio), {
      headers: {
        ...headers,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': Buffer.from(randomUUID().slice(0, 16)).toString('base64'),
        'Sec-WebSocket-Version': '13',
      },
    });
    req.once('upgrade', (response, socket) => {
      socket.destroy();
      resolve(response.statusCode);
    });
    req.once('response', response => {
      response.resume();
      resolve(response.statusCode);
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('WebSocket handshake timed out')));
    req.end();
  });
}
