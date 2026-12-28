import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { buildContext } from '../../../web/js/context.js';

export const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../web');
export const SESSION_KEY = 'soscity.session';

export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** A fetch() that talks straight to the real Express app: the web code and the API are tested together, with no network. */
export function appFetch(app) {
  return async (url, init = {}) => {
    const u = new URL(url, 'http://localhost');
    let req = request(app)[(init.method ?? 'GET').toLowerCase()](u.pathname + u.search);
    for (const [k, v] of Object.entries(init.headers ?? {})) req = req.set(k, v);
    const res = init.body ? await req.send(init.body) : await req;
    return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => JSON.parse(res.text) };
  };
}

const PAGE_MODULE = { 'index.html': 'home' };

/** Loads a real HTML page into jsdom, wires the real page module to the app, and waits for its start-up to finish. */
export async function openPage(file, { app, storage = memoryStorage(), search = '', hash = '', navigator, lasting = null, fetchFn = appFetch(app) }) {
  const html = fs.readFileSync(path.join(WEB_DIR, file), 'utf8');
  const dom = new JSDOM(html); // scripts in the page are not run: we call the module ourselves
  const navigations = [];
  const win = { location: { pathname: `/${file}`, search, hash, assign: (u) => navigations.push(u) }, navigator };
  const ctx = buildContext({ doc: dom.window.document, win, fetchFn, storage, lasting, base: '' });
  ctx.start();
  const mod = await import(`../../../web/js/pages/${PAGE_MODULE[file] ?? file.replace('.html', '')}.js`);
  await mod.init(ctx);
  const doc = dom.window.document;
  return { ctx, doc, win: dom.window, navigations, storage, $: (id) => doc.getElementById(id) };
}

export async function waitFor(fn, what = 'condition') {
  const end = Date.now() + 4000;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => { setTimeout(r, 5); });
  }
}

export const submit = (form) => form.requestSubmit();
export function tick(page, el, on = true) {
  el.checked = on;
  el.dispatchEvent(new page.win.Event('change', { bubbles: true }));
}
export const saveSession = (storage, session) => storage.setItem(SESSION_KEY, JSON.stringify(session));
export const savedSession = (storage) => JSON.parse(storage.getItem(SESSION_KEY));
export const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
