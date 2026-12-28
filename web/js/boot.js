import { buildContext } from './context.js';

const PAGES = new Set(['home', 'signin', 'register', 'account', 'provider', 'admin', 'audit', 'service', 'request', 'track', 'inbox', 'listings', 'bangasos', 'reset', 'complaints', 'missing']);

const page = document.body.dataset.page;
if (PAGES.has(page)) {
  const ctx = buildContext({
    doc: document,
    win: window,
    fetchFn: (...args) => fetch(...args),
    storage: (() => { try { return window.sessionStorage; } catch { return null; } })(),
    lasting: (() => { try { return window.localStorage; } catch { return null; } })(),
    base: (window.SOSCITY_CONFIG && window.SOSCITY_CONFIG.apiBase) || '',
  });
  ctx.start();
  const { init } = await import(`./pages/${page}.js`);
  await init(ctx);
}
