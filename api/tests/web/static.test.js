import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { WEB_DIR } from './harness.js';

const pages = fs.readdirSync(WEB_DIR).filter((f) => f.endsWith('.html'));
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const VALID_PAGES = ['home', 'signin', 'register', 'account', 'provider', 'admin', 'audit', 'service', 'request', 'track', 'inbox', 'listings', 'bangasos', 'reset', 'complaints', 'missing'];

describe('web: every page follows the rules the content-security policy and accessibility need', () => {
  test('there are sixteen pages', () => expect(pages.sort()).toEqual(
    ['account.html', 'admin.html', 'audit.html', 'bangasos.html', 'complaints.html', 'inbox.html', 'index.html', 'listings.html', 'missing.html', 'provider.html', 'register.html', 'request.html', 'reset.html', 'service.html', 'signin.html', 'track.html'],
  ));

  test.each(pages)('%s', (file) => {
    const html = fs.readFileSync(path.join(WEB_DIR, file), 'utf8');
    const doc = new JSDOM(html).window.document;

    expect(doc.documentElement.lang).toBe('en');
    expect(doc.querySelector('meta[name="viewport"]')).not.toBeNull();
    expect(doc.title).toMatch(/SOSemergency/);
    expect(VALID_PAGES).toContain(doc.body.dataset.page);
    expect(doc.querySelector('a.skip[href="#main"]')).not.toBeNull();
    expect(doc.querySelector('main#main')).not.toBeNull();
    expect(doc.querySelector('nav#nav')).not.toBeNull();
    expect(doc.querySelector('a[href="tel:112"]')).not.toBeNull(); // the 112 bar is on every page

    // no inline script, style or event handlers (script-src and style-src are 'self')
    for (const s of doc.querySelectorAll('script')) expect(s.getAttribute('src')).toBeTruthy();
    expect(doc.querySelector('style')).toBeNull();
    for (const el of doc.querySelectorAll('*')) {
      expect(el.hasAttribute('style')).toBe(false);
      for (const a of el.attributes) expect(a.name.startsWith('on')).toBe(false);
    }

    // unique ids, and every form control has a name a screen reader can read
    const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of doc.querySelectorAll('input, select, textarea')) {
      const named = c.getAttribute('aria-label')
        || (c.id && doc.querySelector(`label[for="${c.id}"]`)) || c.closest('label');
      expect([file, c.id, Boolean(named)]).toEqual([file, c.id, true]);
    }
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
  });

  test('scripts and styles are all local files; no inline HTML injection anywhere in the JavaScript', () => {
    for (const file of walk(WEB_DIR).filter((f) => f.endsWith('.js'))) {
      const src = fs.readFileSync(file, 'utf8');
      for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'localStorage']) {
        if (bad === 'localStorage' && path.basename(file) === 'boot.js') continue; // only for "keep me signed in", through session.js
        expect([path.basename(file), bad, src.includes(bad)]).toEqual([path.basename(file), bad, false]);
      }
    }
    expect(fs.readFileSync(path.join(WEB_DIR, 'styles.css'), 'utf8')).not.toMatch(/@import|url\(\s*['"]?https?:/);
  });

  test('the Vercel policy blocks inline code and external scripts', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'vercel.json'), 'utf8'));
    const csp = cfg.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|script-src[^;]*\*/);
  });

  test('web/ holds only static files: no api/ or docs/ folders (Vercel would count api/ as functions)', () => {
    for (const name of fs.readdirSync(WEB_DIR)) expect(['api', 'docs', 'node_modules']).not.toContain(name);
    expect(walk(WEB_DIR).filter((f) => /\.(env|pem|key)$/.test(f))).toEqual([]);
  });

  test('every local file a page or script points to exists, and boot.js knows every page', () => {
    for (const file of pages) {
      const doc = new JSDOM(fs.readFileSync(path.join(WEB_DIR, file), 'utf8')).window.document;
      for (const el of doc.querySelectorAll('script[src], link[href], a[href]')) {
        const ref = el.getAttribute('src') ?? el.getAttribute('href');
        if (/^(https?:|tel:|mailto:|#)/.test(ref)) continue;
        const target = ref.split('#')[0].split('?')[0];
        expect([file, ref, fs.existsSync(path.join(WEB_DIR, target))]).toEqual([file, ref, true]);
      }
    }
    for (const file of walk(path.join(WEB_DIR, 'js'))) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/from '(\.[^']+)'/g)) {
        expect([path.basename(file), m[1], fs.existsSync(path.resolve(path.dirname(file), m[1]))]).toEqual([path.basename(file), m[1], true]);
      }
    }
    const boot = fs.readFileSync(path.join(WEB_DIR, 'js/boot.js'), 'utf8');
    const known = /new Set\(\[([^\]]+)\]\)/.exec(boot)[1].match(/'(\w+)'/g).map((x) => x.replace(/'/g, ''));
    expect(known.sort()).toEqual([...VALID_PAGES].sort());
    for (const name of known) expect(fs.existsSync(path.join(WEB_DIR, 'js/pages', `${name}.js`))).toBe(true);
    const used = pages.map((f) => new JSDOM(fs.readFileSync(path.join(WEB_DIR, f), 'utf8')).window.document.body.dataset.page);
    expect(new Set(used)).toEqual(new Set(known)); // no page without a module, no module without a page
  });
});
