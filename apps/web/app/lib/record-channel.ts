/**
 * AI Recording Channel SDK v1.0 (Zero-Dependency Universal Frontend Bridge)
 *
 * Canonical source: d:\Numeron\video-studio\sdk\record-channel.ts
 * Strictly gated to localhost / 127.0.0.1 / [::1] OR explicit NEXT_PUBLIC_RECORD_CHANNEL=true.
 */

export interface RecAnchorRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  visible: boolean;
  text: string;
}

export interface RecDirectorBridge {
  readonly version: '1.0';
  readonly product: string;
  readonly ready: boolean;
  getRoute: () => string;
  navigate: (path: string) => Promise<boolean>;
  setCleanMode: (enabled: boolean) => void;
  isCleanMode: () => boolean;
  listAnchors: () => Record<string, RecAnchorRect>;
  getAnchor: (id: string) => RecAnchorRect | null;
  scrollToAnchor: (id: string, block?: ScrollLogicalPosition) => RecAnchorRect | null;
  getState: () => Record<string, unknown>;
}

declare global {
  interface Window {
    __REC_DIRECTOR__?: RecDirectorBridge;
  }
}

export interface RecordDirectorOptions {
  product: string;
  enabledByEnv?: boolean;
  navigate?: (path: string) => void | boolean | Promise<void | boolean>;
  getRoute?: () => string;
  getState?: () => Record<string, unknown>;
  testIdAliases?: Record<string, string>;
  extraHideSelectors?: string[];
}

const CLEAN_STORAGE_KEY = '__obelisk_rec_clean__';
const CLEAN_STYLE_ID = 'obelisk-record-channel-clean-style';
const CLEAN_EVENT_NAME = 'obelisk:record-clean-mode';

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export function isRecordingChannelAllowed(enabledByEnv = false): boolean {
  if (typeof window === 'undefined') return false;
  if (enabledByEnv) return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function isRecordingCleanMode(enabledByEnv = false): boolean {
  if (!isRecordingChannelAllowed(enabledByEnv)) return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('rec') === '1') {
      window.sessionStorage.setItem(CLEAN_STORAGE_KEY, '1');
      return true;
    }
    if (params.get('rec') === '0') {
      window.sessionStorage.removeItem(CLEAN_STORAGE_KEY);
      return false;
    }
    return window.sessionStorage.getItem(CLEAN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function syncCleanCanvasStyle(enabled: boolean, extraHideSelectors: string[] = []): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(CLEAN_STYLE_ID);
  if (!enabled) {
    existing?.remove();
    document.documentElement.removeAttribute('data-rec-clean');
    return;
  }
  document.documentElement.setAttribute('data-rec-clean', '1');
  if (existing) return;

  const stillMode = (() => {
    try {
      return new URLSearchParams(window.location.search).get('rec_still') === '1';
    } catch {
      return false;
    }
  })();

  const hideSelectors = [
    'nextjs-portal',
    '[aria-label="Open Next.js Dev Tools"]',
    '[data-rec-hide="true"]',
    ...extraHideSelectors,
  ].join(',\n    ');

  const style = document.createElement('style');
  style.id = CLEAN_STYLE_ID;
  style.textContent = `
    ${hideSelectors} { display: none !important; }
    * { caret-color: transparent !important; scrollbar-width: none !important; }
    *::-webkit-scrollbar { display: none !important; }
    ${stillMode ? '*, *::before, *::after { animation: none !important; transition: none !important; }' : ''}
  `;
  document.head.appendChild(style);
}

function measureElement(id: string, el: Element): RecAnchorRect {
  const rect = el.getBoundingClientRect();
  const style = window.getComputedStyle(el);
  const visible =
    rect.width > 0 &&
    rect.height > 0 &&
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    Number(style.opacity || '1') > 0;

  return {
    id,
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    cx: Math.round(rect.x + rect.width / 2),
    cy: Math.round(rect.y + rect.height / 2),
    visible,
    text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
  };
}

export function setRecordingCleanMode(
  enabled: boolean,
  enabledByEnv = false,
  extraHideSelectors: string[] = []
): void {
  if (!isRecordingChannelAllowed(enabledByEnv)) return;
  try {
    if (enabled) window.sessionStorage.setItem(CLEAN_STORAGE_KEY, '1');
    else window.sessionStorage.removeItem(CLEAN_STORAGE_KEY);
  } catch {
    // ignore
  }
  syncCleanCanvasStyle(enabled, extraHideSelectors);
  window.dispatchEvent(new Event(CLEAN_EVENT_NAME));
}

export function installRecordDirector(options: RecordDirectorOptions): () => void {
  const enabledByEnv = Boolean(options.enabledByEnv);
  const extraHideSelectors = options.extraHideSelectors ?? [];
  const testIdAliases = options.testIdAliases ?? {};

  if (!isRecordingChannelAllowed(enabledByEnv)) return () => {};
  syncCleanCanvasStyle(isRecordingCleanMode(enabledByEnv), extraHideSelectors);

  const findAnchor = (id: string): Element | null => {
    if (typeof document === 'undefined') return null;
    const direct = document.querySelector(`[data-rec="${escapeAttrValue(id)}"]`);
    if (direct) return direct;
    const alias = testIdAliases[id] ?? id;
    return document.querySelector(`[data-testid="${escapeAttrValue(alias)}"]`);
  };

  const listAnchors = (): Record<string, RecAnchorRect> => {
    const out: Record<string, RecAnchorRect> = {};
    if (typeof document === 'undefined') return out;
    document.querySelectorAll('[data-rec]').forEach((el) => {
      const id = el.getAttribute('data-rec');
      if (id) out[id] = measureElement(id, el);
    });
    Object.entries(testIdAliases).forEach(([canonicalId, testId]) => {
      if (out[canonicalId]) return;
      const el = document.querySelector(`[data-testid="${escapeAttrValue(testId)}"]`);
      if (el) out[canonicalId] = measureElement(canonicalId, el);
    });
    return out;
  };

  const bridge: RecDirectorBridge = {
    version: '1.0',
    product: options.product,
    ready: true,
    getRoute: () =>
      options.getRoute ? options.getRoute() : `${window.location.pathname}${window.location.search}`,
    navigate: async (path: string) => {
      if (options.navigate) {
        const res = await options.navigate(path);
        return res === undefined ? true : Boolean(res);
      }
      window.location.assign(path);
      return true;
    },
    setCleanMode: (enabled: boolean) =>
      setRecordingCleanMode(enabled, enabledByEnv, extraHideSelectors),
    isCleanMode: () => isRecordingCleanMode(enabledByEnv),
    listAnchors,
    getAnchor: (id: string) => {
      const el = findAnchor(id);
      return el ? measureElement(id, el) : null;
    },
    scrollToAnchor: (id: string, block: ScrollLogicalPosition = 'center') => {
      const el = findAnchor(id);
      if (!el) return null;
      el.scrollIntoView({ behavior: 'instant', block });
      return measureElement(id, el);
    },
    getState: () => ({
      route: options.getRoute
        ? options.getRoute()
        : `${window.location.pathname}${window.location.search}`,
      cleanMode: isRecordingCleanMode(enabledByEnv),
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
      },
      ...(options.getState ? options.getState() : {}),
    }),
  };

  window.__REC_DIRECTOR__ = bridge;
  return () => {
    if (window.__REC_DIRECTOR__ === bridge) delete window.__REC_DIRECTOR__;
  };
}
