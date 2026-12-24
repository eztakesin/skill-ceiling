import { vi } from 'vitest';
import { STAGE } from '../../src/core/balance.ts';
import { makeRecorder, type Recorder } from './fakeCanvas.ts';

/**
 * The few browser objects the page script touches, faked, so the real `main.ts` can boot in
 * Node: a window, a document, one canvas, localStorage, a frame clock. Tests then click and
 * type through the same event listeners a browser would call.
 */

type Listener = (e: Record<string, unknown>) => void;

export interface FakePage {
  rec: Recorder;
  canvas: { width: number; height: number; style: Record<string, string> };
  storage: Map<string, string>;
  downloads: Array<{ name: string; text: string }>;
  fullscreenCalls: number;
  reloads: number;
  now: number;
  /** Run one animation frame at `now + ms` and return the text drawn. */
  frame(ms?: number): string;
  /** Run frames until `pred` is true; returns the text of the matching frame. */
  framesUntil(pred: (text: string) => boolean, maxMs?: number): string;
  /** Pointer events take stage coordinates; the fake converts them to window coordinates. */
  pointer(type: 'pointerdown' | 'pointerup' | 'pointermove', stageX: number, stageY: number): void;
  click(stageX: number, stageY: number): void;
  key(key: string): void;
  setHidden(hidden: boolean): void;
  fireStorage(key: string | null): void;
  runIntervals(): void;
}

export interface BootOptions {
  width?: number;
  height?: number;
  search?: string;
  hash?: string;
  storage?: Record<string, string>;
}

export async function bootPage(opts: BootOptions = {}): Promise<FakePage> {
  const width = opts.width ?? 1600;
  const height = opts.height ?? 720;
  const rec = makeRecorder();
  const listeners = { window: new Map<string, Listener[]>(), document: new Map<string, Listener[]>(), canvas: new Map<string, Listener[]>() };
  const add = (bag: Map<string, Listener[]>) => (type: string, fn: Listener) => {
    bag.set(type, [...(bag.get(type) ?? []), fn]);
  };
  const fire = (bag: Map<string, Listener[]>, type: string, e: Record<string, unknown>) => {
    for (const fn of bag.get(type) ?? []) fn(e);
  };

  let raf: ((t: number) => void) | null = null;
  const intervals: Array<() => void> = [];
  const storage = new Map<string, string>(Object.entries(opts.storage ?? {}));
  const blobs = new Map<string, string>();
  const downloads: Array<{ name: string; text: string }> = [];

  const canvas = {
    width: 0,
    height: 0,
    style: {} as Record<string, string>,
    getContext: () => rec.ctx,
    addEventListener: add(listeners.canvas),
    focus: () => {},
    setPointerCapture: () => {},
  };

  const page: FakePage = {
    rec,
    canvas,
    storage,
    downloads,
    fullscreenCalls: 0,
    reloads: 0,
    now: 1000,
    frame(ms = 1000 / 60) {
      page.now += ms;
      const cb = raf;
      raf = null;
      rec.reset();
      if (!cb) throw new Error('the page did not ask for another frame');
      cb(page.now);
      if (rec.depth !== 0) throw new Error(`unbalanced save/restore: ${rec.depth}`);
      return rec.screenText();
    },
    framesUntil(pred, maxMs = 120000) {
      const end = page.now + maxMs;
      while (page.now < end) {
        const text = page.frame();
        if (pred(text)) return text;
      }
      throw new Error('condition not reached; last frame said: ' + rec.screenText().slice(0, 400));
    },
    pointer(type, x, y) {
      const scale = Math.min(width / STAGE.w, height / STAGE.h);
      const offX = (width - STAGE.w * scale) / 2;
      const offY = (height - STAGE.h * scale) / 2;
      fire(listeners.canvas, type, {
        clientX: x * scale + offX,
        clientY: y * scale + offY,
        pointerId: 1,
        timeStamp: page.now,
        preventDefault: () => {},
      });
    },
    click(x, y) {
      page.pointer('pointerdown', x, y);
      page.pointer('pointerup', x, y);
    },
    key(key) {
      fire(listeners.window, 'keydown', { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, timeStamp: page.now, preventDefault: () => {} });
    },
    setHidden(hidden) {
      fakeDocument.hidden = hidden;
      fire(listeners.document, 'visibilitychange', {});
    },
    fireStorage(key) {
      fire(listeners.window, 'storage', { key });
    },
    runIntervals() {
      for (const fn of intervals) fn();
    },
  };

  const fakeDocument = {
    hidden: false,
    title: '',
    fullscreenElement: null as unknown,
    getElementById: (id: string) => (id === 'stage' ? canvas : null),
    addEventListener: add(listeners.document),
    exitFullscreen: () => Promise.resolve(),
    documentElement: {
      requestFullscreen: () => {
        page.fullscreenCalls++;
        return Promise.resolve();
      },
    },
    createElement: () => {
      const a = {
        href: '',
        download: '',
        click: () => downloads.push({ name: a.download, text: blobs.get(a.href) ?? '' }),
        remove: () => {},
      };
      return a;
    },
    body: { appendChild: () => {} },
  };

  const fakeWindow = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    addEventListener: add(listeners.window),
    requestAnimationFrame: (cb: (t: number) => void) => {
      raf = cb;
      return 1;
    },
    setInterval: (fn: () => void) => {
      intervals.push(fn);
      return intervals.length;
    },
    setTimeout: () => 0,
    crypto: globalThis.crypto,
    location: {
      search: opts.search ?? '',
      hash: opts.hash ?? '',
      reload: () => {
        page.reloads++;
      },
    },
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    },
  };

  vi.resetModules();
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('document', fakeDocument);
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('__APP_VERSION__', '9.9.9');
  vi.spyOn(performance, 'now').mockImplementation(() => page.now);
  let blobId = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b: Blob | MediaSource) => {
    const url = `blob:fake-${blobId++}`;
    void (b as Blob).text().then((t) => blobs.set(url, t));
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

  await import('../../src/platform/main.ts');
  return page;
}
