import { createSessionStore } from './session.js';
import { createApi } from './api.js';
import { createUi } from './ui.js';
import { renderNav } from './nav.js';
import { addEyes } from './eye.js';

const HOME_FOR = { customer: 'account.html', provider: 'provider.html', admin: 'admin.html' };

/** Everything a page needs, in one object, so pages can be tested with a fake window, storage and fetch. */
export function buildContext({ doc, win, fetchFn, storage, lasting = null, base = '' }) {
  const session = createSessionStore(storage, lasting);
  const api = createApi({ base, fetchFn, session, locks: win.navigator?.locks });
  const ui = createUi(doc);
  const go = (url) => win.location.assign(url);
  const ctx = { doc, win, session, api, ui, go, base };

  /** Keeps a circle invite in the address while someone signs in. Nothing else is carried over. */
  const inviteHash = () => (/^#join=[A-Za-z0-9_-]{43}$/.test(win.location.hash ?? '') ? win.location.hash : '');

  /** Where someone lands after signing in. `next` is only honoured for our own pages. */
  ctx.landing = (user) => {
    if (user.mustChangePassword) return 'account.html?change=1';
    const next = new URLSearchParams(win.location.search).get('next');
    const allowed = { provider: ['provider.html', 'inbox.html', 'account.html'], admin: ['admin.html', 'complaints.html', 'listings.html', 'audit.html', 'account.html'], customer: ['account.html', 'bangasos.html'] };
    return allowed[user.role]?.includes(next) ? `${next}${next === 'bangasos.html' ? inviteHash() : ''}` : HOME_FOR[user.role];
  };

  /** Pages for signed-in roles call this first. Returns false (and navigates) when the visitor should not be here. */
  ctx.require = (roles) => {
    const s = session.get();
    const page = (win.location.pathname || '').split('/').pop() || 'index.html';
    if (!s) { go(`signin.html?next=${encodeURIComponent(page)}${page === 'bangasos.html' ? inviteHash() : ''}`); return false; }
    if (!roles.includes(s.user.role)) { go('account.html'); return false; }
    return true;
  };

  /** One place to show API errors. Expired sessions go to sign-in; temporary passwords go to the password form. */
  ctx.fail = (err, region) => {
    if (err.status === 401 && err.errorCode === 'UNAUTHENTICATED') {
      session.clear();
      go(`signin.html?next=${encodeURIComponent((win.location.pathname || '').split('/').pop() || '')}`);
      return;
    }
    if (err.errorCode === 'PASSWORD_CHANGE_REQUIRED') { go('account.html?change=1'); return; }
    ui.say(region, 'error', err.message || 'Something went wrong. Please try again.');
  };

  /** Repeats a quiet refresh while the page is on screen, and once more when someone comes back to it. */
  ctx.every = (ms, fn) => {
    if (!win.setInterval) return;
    win.setInterval(() => { if (!doc.hidden) fn(); }, ms);
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) fn(); });
  };

  ctx.start = () => { renderNav(ctx); addEyes(ctx); };
  return ctx;
}
