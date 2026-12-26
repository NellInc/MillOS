import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportBuildOpened } from '../serviceWorkerRegistration';

// public/sw.js over several releases, as a browser runs it: one set of caches, a
// worker in charge and one that waits, the open tabs, and a network that is fine,
// slow, in trouble or gone. A start opens when every file its scene needs arrives.
const SCOPE = `${window.location.origin}/v0.40/`;
const SOURCE = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
const MODEL = `${SCOPE}models/silo.glb`;

const script = (name: string, build: string): string => `${SCOPE}assets/${name}-${build}Hash12.js`;
const filesOf = (build: string): Record<string, string> => ({
  [`${SCOPE}index.html`]: `<html data-build="${build}"><script type="module" src="${script('main', build)}"></script></html>`,
  [script('main', build)]: 'main',
  [script('MillScene', build)]: 'scene',
  [script('Panel', build)]: 'panel',
  [MODEL]: `silo ${build}`,
});

interface Tab {
  id: string;
  url: string;
  build: string;
}
/** More models than there is room for in some browsers; the same in every build. */
const PARTS = Array.from({ length: 40 }, (_, part) => `${SCOPE}models/part-${part}.glb`);
interface RunningWorker {
  build: string;
  state?: 'redundant';
  fire: (type: string, event?: Record<string, unknown>) => Promise<void>;
}
type Request = string | { url: string; headers?: Headers };

const urlOf = (request: Request): string => (typeof request === 'string' ? request : request.url);
const originOf = (request: Request): string | null | undefined =>
  typeof request === 'string' ? null : request.headers?.get('Origin');
const isFile = (url: string): boolean => /\/(assets|models)\//.test(url);
const turns = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i += 1) await new Promise((done) => setImmediate(done));
};

class Browser {
  network: 'fine' | 'slow' | 'busy' | 'down' | 'gone' = 'fine';
  /** What a server that is down answers everything with; a busy one only fails its pages. */
  status = 503;
  /** Runs before each file the server hands out. */
  onServe: (url: string) => Promise<void> = async () => {};
  /** How many files the browser has room for, pages and notes aside. */
  room = Infinity;
  /** The host's `Vary`: a stored file then answers only a request with the same such header. */
  varies = '';
  /** The Origin header each stored file was asked for with. */
  private askedWith = new WeakMap<Response, string | null | undefined>();
  caches = new Map<string, Map<string, Response>>();
  readonly cacheStorage = {
    open: async (name: string) => this.open(name),
    has: async (name: string) => this.caches.has(name),
    keys: async () => [...this.caches.keys()],
    delete: async (name: string) => this.caches.delete(name),
    match: async (
      request: Request,
      { cacheName, ...options }: { cacheName: string; ignoreVary?: boolean }
    ) => this.find(this.caches.get(cacheName), request, options),
  };
  private release = '';
  active: RunningWorker | null = null;
  private waiting: RunningWorker | null = null;
  private installing = false;
  private tabs: Tab[] = [];
  /** By tab, the files it has asked for. */
  private loaded = new Map<string, string[]>();
  private starts = 0;

  deploy(build: string): void {
    this.release = build;
  }

  async install(): Promise<RunningWorker> {
    this.installing = true;
    try {
      const worker = this.run(this.release);
      await worker.fire('install');
      this.waiting = worker;
      return worker;
    } finally {
      this.installing = false;
    }
  }

  async takeOver(worker = this.waiting): Promise<void> {
    if (this.active) this.active.state = 'redundant';
    this.active = worker;
    await worker?.fire('activate');
  }

  /** A release whose worker installed and took over, its page never yet opened. */
  async installRelease(build: string): Promise<void> {
    this.deploy(build);
    await this.install();
    await this.takeOver();
  }

  /** The browser stops an idle worker; what it only remembered is gone. */
  stopWorker(): void {
    if (this.active) this.active = this.run(this.active.build);
  }

  /** What the player meets: the build that opens, or what went wrong. */
  async start(how: { leave?: boolean; beside?: boolean; query?: string } = {}): Promise<string> {
    const { leave = false, beside = false, query = '' } = how;
    if (!beside) this.tabs = [];
    const id = `tab ${(this.starts += 1)}`;
    const url = `${SCOPE}${query}`;
    const page = await this.request(url, id, true);
    const build = /data-build="(\w+)"/.exec(await page.text())?.[1];
    if (!build) return 'no page';
    this.tabs.push({ id, url, build });
    const needed = leave ? ['main'] : ['main', 'MillScene'];
    const files = needed.map((name) => script(name, build));
    for (const file of leave ? files : [...files, MODEL]) {
      if ((await this.request(file, id)).status !== 200) return `${build} cannot finish`;
    }
    if (!leave) {
      await this.onOpened();
      await this.report(build, id);
    }
    return leave ? `${build} left` : build;
  }

  /** Runs as the scene has opened, before the page says so. */
  onOpened: () => Promise<void> = async () => {};
  /** What the browser makes of the list of files a page has loaded. */
  list: (urls: string[]) => { urls: string[]; cut?: boolean } = (urls) => ({ urls });

  async report(build: string, id: string, worker = this.active): Promise<void> {
    const entry = script('main', build);
    const files = this.list(this.loaded.get(id) ?? []);
    this.isReporting = true;
    await this.tell({ type: 'BUILD_OPENED', cacheVersion: build, entry, ...files }, id, worker);
    this.isReporting = false;
  }

  async tell(data: Record<string, unknown>, id = '', worker = this.active): Promise<void> {
    await worker?.fire('message', {
      data,
      source: { id },
      ports: [{ postMessage: () => {} }],
    });
  }

  /** What the tab that opened `build` gets for a file it asks for now. */
  async ask(build: string, url: string): Promise<Response> {
    return this.request(url, this.tabs.find((open) => open.build === build)!.id);
  }

  /** What a web worker of a page gets: its requests carry an id that is no tab's. */
  async askFromWebWorker(url: string): Promise<Response> {
    return this.request(url, 'web worker');
  }

  /** Whether the panel of the tab that opened `build` still loads. */
  async panelOpens(build: string): Promise<boolean> {
    return (await this.ask(build, script('Panel', build))).status === 200;
  }

  closeTab(build: string): void {
    this.tabs = this.tabs.filter((tab) => tab.build !== build);
  }

  /** The builds with anything stored. */
  stored(): string[] {
    return [...new Set([...this.caches.keys()].map((name) => name.split('-').at(-1)!))].sort();
  }

  /** Whether a page has said that its scene opened and the worker is still at it. */
  isReporting = false;

  private async serve(request: Request): Promise<Response> {
    const url = urlOf(request);
    const isPage = [SCOPE, `${SCOPE}index.html`].includes(url.split('?')[0]);
    if (this.network === 'gone') throw new TypeError('Failed to fetch');
    if (this.network === 'down' && !this.installing)
      return new Response('', { status: this.status });
    if (isPage && !this.installing) {
      if (this.network === 'busy') return new Response('', { status: 503 });
      if (this.network === 'slow') await turns(50);
    }
    await this.onServe(url);
    const file = PARTS.includes(url)
      ? 'part'
      : filesOf(this.release)[isPage ? `${SCOPE}index.html` : url];
    const headers = { Vary: this.varies };
    return file === undefined ? new Response('', { status: 404 }) : new Response(file, { headers });
  }

  private async request(url: string, tab: string, isPage = false): Promise<Response> {
    if (!isPage) this.loaded.set(tab, [...(this.loaded.get(tab) ?? []), url]);
    if (!this.active) return this.serve(url);
    let answer: Promise<Response> | undefined;
    // A page's scripts are `crossorigin`, so it asks for them as if for another site's.
    const headers = new Headers(isPage ? {} : { Origin: window.location.origin });
    await this.active.fire('fetch', {
      request: { url, method: 'GET', mode: isPage ? 'navigate' : 'cors', headers },
      clientId: isPage ? '' : tab,
      resultingClientId: isPage ? tab : '',
      respondWith: (value: Promise<Response>) => (answer = value),
    });
    return answer!;
  }

  private find(
    entries: Map<string, Response> | undefined,
    request: Request,
    { ignoreVary = false }: { ignoreVary?: boolean } = {}
  ): Response | undefined {
    const file = entries?.get(urlOf(request));
    const isOther =
      file?.headers.get('Vary') === 'Origin' && this.askedWith.get(file) !== originOf(request);
    return isOther && !ignoreVary ? undefined : file?.clone();
  }

  private open(name: string) {
    if (!this.caches.has(name)) this.caches.set(name, new Map());
    const entries = this.caches.get(name)!;
    return {
      match: async (request: Request, options?: { ignoreVary?: boolean }) =>
        this.find(entries, request, options),
      put: async (request: Request, response: Response) => {
        const url = urlOf(request);
        const files = [...this.caches.values()]
          .flatMap((cache) => [...cache.keys()])
          .filter(isFile);
        if (isFile(url) && !entries.has(url) && files.length >= this.room)
          throw new DOMException('Full', 'QuotaExceededError');
        entries.set(url, response);
        this.askedWith.set(response, originOf(request));
      },
      delete: async (request: Request) => entries.delete(urlOf(request)),
      keys: async () => [...entries.keys()].map((url) => ({ url })),
    };
  }

  /** Whether a worker knows its own state; not every browser tells it. */
  tellsState = true;

  private run(build: string): RunningWorker {
    const listeners = new Map<string, (event: unknown) => void>();
    const isInstalling = (): object | null => (this.installing ? {} : null);
    const own = (): object | undefined =>
      this.tellsState ? { state: worker.state ?? 'activated' } : undefined;
    runInNewContext(SOURCE.replaceAll('__MILLOS_CACHE_VERSION__', build), {
      URL,
      Response,
      fetch: (request: Request) => this.serve(request),
      // Only a page's own time limit runs out here, and only on a slow network.
      setTimeout: (run: () => void, delay: number) =>
        delay < 4000 || this.network === 'slow' ? setImmediate(run) : undefined,
      clearTimeout: () => {},
      caches: this.cacheStorage,
      self: {
        get serviceWorker() {
          return own();
        },
        registration: {
          scope: SCOPE,
          get installing() {
            return isInstalling();
          },
        },
        location: new URL(SCOPE),
        clients: { claim: async () => {}, matchAll: async () => this.tabs },
        addEventListener: (type: string, listener: (event: unknown) => void) =>
          listeners.set(type, listener),
      },
    });
    const worker: RunningWorker = {
      build,
      fire: async (type, event = {}) => {
        const lifetime: Promise<unknown>[] = [];
        listeners.get(type)!({
          ...event,
          waitUntil: (value: Promise<unknown>) => lifetime.push(value),
          respondWith: (value: Promise<Response>) => {
            (event.respondWith as (value: Promise<Response>) => void)(value);
            lifetime.push(value);
          },
        });
        // More can join while the first ones run.
        for (let i = 0; i < lifetime.length; i += 1) await lifetime[i];
      },
    };
    return worker;
  }
}

describe('a start without a good network, over several releases', () => {
  let browser: Browser;

  // Build A installed, took over and was played.
  beforeEach(async () => {
    browser = new Browser();
    await browser.installRelease('A');
    expect(await browser.start()).toBe('A');
  });

  it('opens the build that was there until a newer one has opened', async () => {
    await browser.installRelease('B');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
    browser.stopWorker();
    expect(await browser.start()).toBe('A');
    browser.network = 'fine';
    expect(await browser.start()).toBe('B');
    expect(browser.stored()).toEqual(['B']);
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
  });

  // Vite's own server sends it, as does any host that answers for several sites.
  it('finds what it stored where the host varies its files by origin', async () => {
    browser = new Browser();
    browser.varies = 'Origin';
    await browser.installRelease('A');
    expect(await browser.start()).toBe('A');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
    browser.network = 'fine';
    await browser.installRelease('B');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
    browser.network = 'fine';
    expect(await browser.start()).toBe('B');
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
  });

  it.each(['slow', 'busy'] as const)(
    'gives up on an older build with a part missing when the server is only %s',
    async (network) => {
      browser = new Browser();
      await browser.installRelease('A');
      await browser.start({ leave: true });
      await browser.installRelease('B');
      browser.network = network;
      expect(await browser.start()).toBe('A cannot finish');
      browser.stopWorker();
      expect(await browser.start()).toBe('B');
    }
  );

  it('still opens the older build when only a panel of it is missing', async () => {
    await browser.installRelease('B');
    for (const network of ['slow', 'busy', 'gone'] as const) {
      browser.network = network;
      expect(await browser.start(), network).toBe('A');
      expect(await browser.panelOpens('A'), network).toBe(false);
      browser.stopWorker();
    }
  });

  // The scene's lettering loads its font from a web worker, and one that never
  // arrives keeps the loading cover up.
  it.each([503, 429])('opens the older build whole when every answer is %i', async (status) => {
    await browser.installRelease('B');
    browser.network = 'down';
    browser.status = status;
    expect(await browser.start()).toBe('A');
    expect(await (await browser.askFromWebWorker(MODEL)).text()).toBe('silo A');
    // What nobody has a copy of still fails as the server says.
    expect((await browser.askFromWebWorker(`${SCOPE}models/new.glb`)).status).toBe(status);
  });

  it('stores a build again once the older one has made room for it', async () => {
    // Beside the three files of A there is room for B's script and no more.
    browser.room = 4;
    await browser.installRelease('B');
    expect(await browser.start()).toBe('B');
    expect(browser.stored()).toEqual(['B']);
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
  });

  // The browser stops an idle worker, and with it goes all it only remembered.
  it('knows what it had no room for after its worker was stopped', async () => {
    browser.room = 4;
    await browser.installRelease('B');
    browser.onOpened = async () => browser.stopWorker();
    expect(await browser.start()).toBe('B');
    expect(browser.stored()).toEqual(['B']);
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
  });

  it.each(['before', 'while'])(
    'keeps the older build when the network goes %s a new one is stored',
    async (when) => {
      browser.room = 4;
      await browser.installRelease('B');
      const goes = async () => void (browser.network = 'gone');
      browser.onOpened = async () => {
        if (when === 'before') await goes();
        // One of the two files that are missing arrives, and the other does not.
        else browser.onServe = async (url) => void (url === MODEL && (await goes()));
      };
      expect(await browser.start()).toBe('B');
      browser.onOpened = async () => {};
      browser.onServe = async () => {};
      browser.stopWorker();
      browser.network = 'gone';
      expect(await browser.start()).toBe('A');
      browser.network = 'fine';
      expect(await browser.start()).toBe('B');
      browser.network = 'gone';
      expect(await browser.start()).toBe('B');
    }
  );

  // Some browsers keep that list to themselves, and each has room for only so many.
  it.each([
    ['none', () => ({ urls: [] })],
    ['the first of them', (urls: string[]) => ({ urls: urls.slice(0, 1), cut: true })],
  ])('keeps the older build when the browser lists %s of the files loaded', async (_, list) => {
    browser.room = 4;
    await browser.installRelease('B');
    browser.list = list;
    expect(await browser.start()).toBe('B');
    expect(browser.stored()).toEqual(['A', 'B']);
    browser.stopWorker();
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
  });

  it('asks again for only a few files where there is no room for a build', async () => {
    browser.room = 3;
    for (const url of PARTS) await browser.ask('A', url);
    let served = 0;
    browser.onServe = async () => void (served += 1);
    await browser.report('A', 'tab 1');
    expect(served).toBeLessThan(6);
    // What was whole before still opens.
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
  });

  it('gives a page of the next build its own model, and keeps this one for its own pages', async () => {
    browser.deploy('B');
    expect(await browser.start()).toBe('B');
    expect(await (await browser.ask('B', MODEL)).text()).toBe('silo B');
    browser.stopWorker();
    expect(await (await browser.ask('B', MODEL)).text()).toBe('silo B');
    const kept = await browser.cacheStorage.match(MODEL, { cacheName: 'mill-v0.40-world-A' });
    expect(await kept?.text()).toBe('silo A');
    // Better the older one than none.
    browser.network = 'gone';
    expect(await (await browser.ask('B', MODEL)).text()).toBe('silo A');
  });

  it('opens the last build after its cache was cleared and it was played on', async () => {
    await browser.tell({ type: 'CLEAR_CACHE' });
    expect(browser.stored()).toEqual([]);
    await browser.start();
    await browser.installRelease('B');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
  });

  it.each(['', '?lang=pt-BR'])(
    'opens a build that was played before its own worker was there (%s)',
    async (query) => {
      browser.deploy('B');
      expect(await browser.start({ query })).toBe('B');
      browser.network = 'gone';
      expect(await browser.start()).toBe('B');
      browser.network = 'fine';
      await browser.install();
      await browser.takeOver();
      browser.network = 'slow';
      expect(await browser.start()).toBe('B');
    }
  );

  it('keeps the older caches while such a build still needs a file from them', async () => {
    browser.deploy('B');
    await browser.start();
    await browser.install();
    await browser.takeOver();
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
    browser.stopWorker();
    expect(await browser.start()).toBe('B');
    expect(browser.stored()).toEqual(['A', 'B']);
    browser.network = 'fine';
    expect(await browser.start()).toBe('B');
    expect(browser.stored()).toEqual(['B']);
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
  });

  it('does not open a page of the next build that the player left as it loaded', async () => {
    browser.deploy('B');
    expect(await browser.start({ leave: true })).toBe('B left');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
  });

  it('leaves a second tab the files of the build it plays', async () => {
    await browser.installRelease('B');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
    browser.network = 'fine';
    // Panel A was opened under its own worker's care once, so only the caches have it.
    const panels = [...browser.caches].find(([name]) => name.endsWith('shell-A'))![1];
    panels.set(script('Panel', 'A'), new Response('panel'));
    expect(await browser.start({ beside: true })).toBe('B');
    expect(await browser.panelOpens('A')).toBe(true);
    expect(browser.stored()).toEqual(['A', 'B']);

    // As long as both tabs are open, however many releases later.
    await browser.installRelease('C');
    expect(await browser.panelOpens('A')).toBe(true);
    expect(browser.stored()).toEqual(['A', 'B', 'C']);
    browser.stopWorker();
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
    browser.network = 'fine';
    expect(await browser.start()).toBe('C');
    expect(browser.stored()).toEqual(['C']);
  });

  it('still does when the tab whose build is being reported is closed meanwhile', async () => {
    await browser.installRelease('B');
    const panels = [...browser.caches].find(([name]) => name.endsWith('shell-A'))![1];
    panels.set(script('Panel', 'A'), new Response('panel'));
    browser.onOpened = async () => browser.closeTab('B');
    expect(await browser.start({ beside: true })).toBe('B');
    expect(await browser.panelOpens('A')).toBe(true);
  });

  it.each([true, false])(
    'spares a build that takes over while the one before it is being reported (told: %s)',
    async (told) => {
      browser.tellsState = told;
      await browser.installRelease('B');
      const replaced = browser.active;
      // B still lacks a file as its page says it has opened.
      browser.onOpened = async () => {
        for (const files of browser.caches.values()) files.delete(MODEL);
      };
      browser.onServe = async (url) => {
        if (url !== MODEL || browser.active !== replaced || !browser.isReporting) return;
        browser.onServe = async () => {};
        await browser.installRelease('C');
        browser.deploy('B');
      };
      expect(await browser.start()).toBe('B');
      expect(browser.active).not.toBe(replaced);
      expect(browser.stored()).toContain('C');
    }
  );

  it('keeps the build that opened last over an older one that is still here', async () => {
    await browser.installRelease('B');
    await browser.start({ beside: true });
    browser.closeTab('A');
    await browser.installRelease('C');
    expect(browser.stored()).toEqual(['B', 'C']);
    browser.network = 'gone';
    expect(await browser.start()).toBe('B');
  });

  it('makes room at the next start once the second tab is closed', async () => {
    await browser.installRelease('B');
    await browser.start({ beside: true });
    expect(browser.stored()).toEqual(['A', 'B']);
    browser.closeTab('A');
    await browser.start();
    expect(browser.stored()).toEqual(['B']);
  });

  it('spares a build that is still installing when the one before it takes over', async () => {
    browser.deploy('B');
    const next = await browser.install();
    browser.deploy('C');
    browser.onServe = async (url) => {
      if (url !== script('main', 'C')) return;
      browser.onServe = async () => {};
      await browser.takeOver(next);
    };
    await browser.install();
    await browser.takeOver();
    expect(await browser.start()).toBe('C');
    await browser.installRelease('D');
    browser.network = 'gone';
    expect(await browser.start()).toBe('C');
  });

  it('knows a first visit whose worker came after the scene had opened', async () => {
    browser = new Browser();
    browser.deploy('A');
    expect(await browser.start()).toBe('A');
    await browser.install();
    await browser.takeOver();
    const loaded = [SCOPE, script('main', 'A'), script('MillScene', 'A'), MODEL];
    const handOver = browser.tell({ type: 'CACHE_URLS', urls: loaded });
    await Promise.all([handOver, browser.report('A', 'tab 1')]);
    await browser.installRelease('B');
    browser.network = 'gone';
    expect(await browser.start()).toBe('A');
  });

  it('survives a visit to an archived release, whose worker clears every millos- cache', async () => {
    for (const name of browser.caches.keys()) expect(name).not.toMatch(/^millos-/);
  });

  describe('from a build published before the caches changed their names', () => {
    // Those builds left no notes either.
    const asPublished = () => {
      for (const [name, files] of [...browser.caches]) {
        browser.caches.delete(name);
        const kept = [...files].filter(([url]) => /\.(html|js|glb)$/.test(url));
        browser.caches.set(name.replace(/^mill-/, 'millos-'), new Map(kept));
      }
    };
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      Reflect.deleteProperty(navigator, 'serviceWorker');
      document.head.replaceChildren();
    });

    it('takes over from it', async () => {
      asPublished();
      await browser.installRelease('B');
      browser.network = 'gone';
      expect(await browser.start()).toBe('A');
      browser.network = 'fine';
      expect(await browser.start()).toBe('B');
      expect(browser.stored()).toEqual(['B']);
    });

    // Its worker does not know BUILD_OPENED, so the page leaves the note itself.
    it.each(['B', 'C'])(
      'opens the build played under its worker, as %s takes over',
      async (next) => {
        browser.deploy('B');
        await browser.start();
        asPublished();
        const [, files] = [...browser.caches].find(([name]) => name.endsWith('shell-A'))!;
        files.set(SCOPE, new Response(filesOf('B')[`${SCOPE}index.html`]));
        vi.stubEnv('BASE_URL', '/v0.40/');
        vi.stubGlobal('caches', browser.cacheStorage);
        const postMessage = ({ type }: { type: string }, ports?: MessagePort[]) =>
          type === 'GET_BUILD_INFO' && ports?.[0].postMessage({ cacheVersion: 'A' });
        Object.defineProperty(navigator, 'serviceWorker', {
          configurable: true,
          value: { controller: { postMessage } },
        });
        const entry = document.head.appendChild(document.createElement('script'));
        entry.type = 'module';
        entry.src = script('main', 'B');
        await reportBuildOpened();
        await browser.installRelease(next);
        browser.network = 'gone';
        expect(await browser.start()).toBe('B');
      }
    );
  });
});
