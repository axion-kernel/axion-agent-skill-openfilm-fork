/** Optional HTTP and WebSocket transport provided by an isolated UserService frame. */
type ManagedSocket = Pick<WebSocket, 'readyState' | 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose'>;
type ManagedService = {
  fetch(path: string, init?: RequestInit): Promise<Response>;
  openWebSocket(path: string): ManagedSocket;
};

function managedService(): ManagedService | undefined {
  return (globalThis as typeof globalThis & { axionUserService?: ManagedService }).axionUserService;
}

export function studioFetch(path: string, init?: RequestInit): Promise<Response> {
  return managedService()?.fetch(path, init) ?? fetch(path, init);
}

export function studioSocket(path: string): ManagedSocket {
  const service = managedService();
  if (service) return service.openWebSocket(path);
  const target = new URL(path, location.href);
  target.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(target);
}

/** The Studio server declares the public mount in the editor document it serves. */
export function studioMount(): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector<HTMLMetaElement>('meta[name="openfilm-mount"]')?.content ?? '';
}

function localPath(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    throw new TypeError('Studio paths must start at the application root');
  }
  return path;
}

/** An HTTP resource stays on the wire, including when the editor uses hash routes. */
export function studioPath(path: string): string {
  return (managedService() ? '' : studioMount()) + localPath(path);
}

export function studioRoute(address: Pick<Location, 'pathname' | 'hash'> = location): string {
  if (!managedService() && !studioMount()) return address.pathname;
  const route = address.hash.slice(1).split(/[?#]/, 1)[0];
  return route?.startsWith('/') && !route.startsWith('//') && !route.includes('\\') ? route : '/';
}

/** A managed editor always loads from the mount root. The fragment belongs to the UI. */
export function studioRouteURL(path: string): string {
  if (managedService()) return `#${localPath(path)}`;
  const mount = studioMount();
  return mount ? `${mount}/#${localPath(path)}` : localPath(path);
}
