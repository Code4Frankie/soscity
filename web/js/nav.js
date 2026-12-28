export function renderNav(ctx) {
  const { doc, win, session, ui } = ctx;
  const nav = doc.getElementById('nav');
  if (!nav) return;
  const s = session.get();
  const links = [['index.html', 'Find help']];
  if (!s || s.user.role === 'customer') links.push(['request.html', 'Send a request'], ['bangasos.html', 'BangaSOS'], ['missing.html', 'Kidnapped or missing?']);
  if (!s) links.push(['signin.html', 'Sign in'], ['register.html', 'List your service']);
  else {
    if (s.user.role === 'provider') links.push(['inbox.html', 'Requests'], ['provider.html', 'My profile']);
    if (s.user.role === 'admin') links.push(['admin.html', 'Review queue'], ['complaints.html', 'Complaints'], ['listings.html', 'Listings'], ['audit.html', 'Audit log']);
    links.push(['account.html', 'Account']);
  }
  const bar = doc.getElementById('bar-sos');
  if (bar) bar.hidden = Boolean(s) && s.user.role !== 'customer'; // staff accounts have no circles
  const here = (win.location.pathname || '').split('/').pop() || 'index.html';
  ui.clear(nav);
  for (const [href, text] of links) {
    nav.append(ui.h('a', { href, text, 'aria-current': href === here ? 'page' : undefined }));
  }
}
