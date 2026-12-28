import { label } from '../ui.js';
import { ago, callButtons, loadPlaces } from '../places.js';

export async function init(ctx) {
  const { doc, ui, api, session, go } = ctx;
  if (!ctx.require(['customer', 'provider', 'admin'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');

  let me;
  try {
    me = await api.get('/me', { auth: true });
  } catch (err) {
    ctx.fail(err, notice);
    return;
  }

  const roleName = { customer: 'Customer', provider: 'Service provider', admin: 'Admin' }[me.role];
  const rows = [['Role', roleName], ['Mobile number', me.phone ?? (me.contactPhone ? `${me.contactPhone} (not checked)` : 'Not set')], ['Email', me.email ?? 'Not set']];
  if (me.accountType) rows.push(['Account type', label.accountType[me.accountType]]);
  const who = $('who');
  ui.clear(who);
  for (const [k, v] of rows) who.append(ui.h('dt', { text: k }), ui.h('dd', { text: v }));

  const links = $('links');
  if (me.role === 'provider') links.append(ui.h('a', { class: 'btn', href: 'inbox.html', text: 'See requests' }), ui.h('a', { class: 'btn btn-quiet', href: 'provider.html', text: 'Edit my profile' }));
  if (me.role === 'admin') {
    links.append(ui.h('a', { class: 'btn', href: 'admin.html', text: 'Review queue' }),
      ui.h('a', { class: 'btn btn-quiet', href: 'audit.html', text: 'Audit log' }));
  }
  if (me.role === 'customer') {
    links.append(ui.h('a', { class: 'btn', href: 'request.html', text: 'Send a help request' }),
      ui.h('a', { class: 'btn', href: 'bangasos.html', text: 'BangaSOS, circles and clusters' }),
      ui.h('a', { class: 'btn btn-quiet', href: 'index.html', text: 'Find a provider' }));
    try {
      const [places, { items }] = await Promise.all([loadPlaces(ctx), api.get('/me/requests', { auth: true })]);
      if (items.length) {
        links.after(ui.h('section', { id: 'my-requests' }, ui.h('h2', { text: 'Your requests' }),
          ui.h('ul', { class: 'list' }, items.map((r) => ui.h('li', { class: 'row' },
            ui.h('div', {}, ui.h('strong', { text: places.category(r.category) }), ui.h('span', { class: 'hint', text: `${places.place(r)}, ${ago(r.createdAt)}` })),
            ui.h('span', { class: 'badge', text: label.request[r.status] }),
            r.status === 'accepted' && r.provider && callButtons(ui, r.provider.displayName, r.provider.contactPhones.slice(0, 1)))))));
      }
    } catch (err) { ctx.fail(err, notice); }
  }

  const form = $('password-form');
  form.hidden = me.role === 'customer'; // customers sign in with a code and have no password
  const mustChange = me.mustChangePassword || new URLSearchParams(ctx.win.location.search).has('change');
  if (mustChange && !form.hidden) {
    ui.say(notice, 'info', 'You are using a temporary password. Please set a new one to continue.');
    $('p-current').focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = $('p-current').value;
    const newPassword = $('p-new').value;
    if (!currentPassword) { ui.say(notice, 'error', 'Enter your current password.'); return; }
    if (newPassword.length < 10) { ui.say(notice, 'error', 'Your new password needs at least 10 characters.'); return; }
    if (newPassword !== $('p-new2').value) { ui.say(notice, 'error', 'The two new passwords do not match.'); return; }
    ui.busy($('p-go'), true);
    try {
      const s = await api.post('/auth/password/change', { currentPassword, newPassword }, { auth: true });
      session.set(s);
      form.reset();
      ui.say(notice, 'ok', 'Password changed. You were signed out on other devices.');
      if (mustChange) go(ctx.landing(s.user));
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('p-go'), false);
    }
  });

  $('signout-all').addEventListener('click', async () => {
    ui.busy($('signout-all'), true);
    try {
      await api.post('/auth/logout-all', {}, { auth: true });
      session.clear();
      go('signin.html');
    } catch (err) { // unlike a normal sign-out, this must not look done when the server never heard it
      ctx.fail(err, notice);
    } finally { ui.busy($('signout-all'), false); }
  });

  $('signout').addEventListener('click', async () => {
    try { await api.post('/auth/logout', { refreshToken: session.get()?.refreshToken ?? '' }, { auth: true }); } catch { /* sign out locally anyway */ }
    session.clear();
    go('index.html');
  });
}
