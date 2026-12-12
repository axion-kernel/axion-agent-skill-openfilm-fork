/** Optional HTTP and WebSocket transport provided by an isolated UserService frame. */
type ManagedSocket = Pick<WebSocket, 'readyState' | 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose'>;
type ManagedService = {
  fetch(path: string, init?: RequestInit): Promise<Response>;
  openWebSocket(path: string): ManagedSocket;
  openFrame(endpoint: string, path: string): Promise<void>;
};

function managedService(): ManagedService | undefined {
  return (globalThis as typeof globalThis & { axionUserService?: ManagedService }).axionUserService;
}

/** Whether Studio is using the isolated sidebar transport. */
export function hasManagedStudioTransport(): boolean {
  return managedService() !== undefined;
}

export async function openStudioFrame(endpoint: 'preview' | 'plugins', path: string): Promise<void> {
  const service = managedService();
  if (!service) throw new Error('Studio does not have a managed frame transport.');
  await service.openFrame(endpoint, localPath(path));
}

export function studioFetch(path: string, init?: RequestInit): Promise<Response> {
  return managedService()?.fetch(path, init) ?? fetch(path, init);
}

/** Native Studio loads the worklet by URL. The managed frame receives its module through the service bridge. */
export async function loadStudioAudioWorklet(context: BaseAudioContext, path: string): Promise<void> {
  const service = managedService();
  if (!service) {
    await context.audioWorklet.addModule(path);
    return;
  }
  const response = await service.fetch(path);
  if (!response.ok) throw new Error('The Studio worklet could not be loaded.');
  const module = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(module);
  } finally {
    URL.revokeObjectURL(module);
  }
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

/** The isolated document uses hash navigation even though it has no HTML base element. */
export function studioUsesHashRoute(): boolean {
  return hasManagedStudioTransport() || Boolean(studioMount());
}

export function studioRoute(address: Pick<Location, 'pathname' | 'hash'> = location): string {
  if (!studioUsesHashRoute()) return address.pathname;
  const route = address.hash.slice(1).split(/[?#]/, 1)[0];
  return route?.startsWith('/') && !route.startsWith('//') && !route.includes('\\') ? route : '/';
}

/** A managed editor always loads from the mount root. The fragment belongs to the UI. */
export function studioRouteURL(path: string): string {
  if (managedService()) return `#${localPath(path)}`;
  const mount = studioMount();
  return mount ? `${mount}/#${localPath(path)}` : localPath(path);
}
