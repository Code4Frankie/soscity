import { label } from '../ui.js';

const METHODS = {
  cac_checked: 'Checked the CAC number', phone_call: 'Called the provider', site_visit: 'Visited the business',
  referral: 'Confirmed through a referral', other: 'Other',
};
const REJECT = {
  incomplete: 'Profile is incomplete', cannot_verify: 'Could not verify the business',
  not_an_emergency_service: 'Not an emergency service', duplicate: 'Duplicate profile', other: 'Other',
};
const SUSPEND = {
  complaint: 'Complaint received', fraud_suspected: 'Fraud suspected', requested_by_provider: 'The provider asked for it',
  policy_breach: 'Broke the rules', other: 'Other',
};

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  if (!ctx.require(['admin'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');

  let catName = {}; let cityName = {}; let areaName = {};
  try {
    const [cats, areas] = await Promise.all([api.get('/categories'), api.get('/areas')]);
    catName = Object.fromEntries(cats.categories.map((c) => [c.slug, c.name]));
    for (const c of areas.cities) { cityName[c.slug] = c.name; for (const a of c.areas) areaName[`${c.slug}/${a.slug}`] = a.name; }
  } catch { /* names fall back to the codes */ }

  let cursor = null;

  async function loadList(reset) {
    if (reset) { cursor = null; ui.clear($('queue')); }
    const params = new URLSearchParams({ status: $('status-filter').value, limit: '20' });
    if (cursor) params.set('cursor', cursor);
    try {
      const page = await api.get(`/admin/providers?${params}`, { auth: true });
      for (const p of page.items) {
        const where = p.cities.map((c) => cityName[c] ?? c).join(', ');
        $('queue').append(ui.h('li', { class: 'row' },
          ui.h('div', {}, ui.h('strong', { text: p.displayName }),
            ui.h('span', { class: 'hint', text: `${label.accountType[p.accountType] ?? 'Provider'}${where ? `, ${where}` : ''}` })),
          ui.h('span', { class: `badge badge-${p.status}`, text: label.status[p.status] }),
          ui.h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Review ${p.displayName}`, text: 'Review', onclick: () => openDetail(p.id) })));
      }
      cursor = page.nextCursor;
      $('more').hidden = !cursor;
      $('empty').hidden = $('queue').children.length > 0;
    } catch (err) {
      ctx.fail(err, notice);
    }
  }

  function facts(d) {
    const phones = d.contactPhones.length ? d.contactPhones.map((n, i) => [i ? ', ' : '', ui.h('a', { href: `tel:${n}`, text: n })]) : 'None';
    const where = d.coverage.length
      ? d.coverage.map((c) => `${cityName[c.city] ?? c.city}: ${c.citywide ? 'whole city' : c.areas.map((a) => areaName[`${c.city}/${a}`] ?? a).join(', ')}`).join('. ')
      : 'None';
    const a = d.availability;
    const when = a.is24Hours ? '24 hours, every day'
      : (a.hours.map((h) => `${label.days[h.day]} ${h.open} to ${h.close}`).join('. ') || 'No opening hours set');
    const rows = [
      ['Business name', d.displayName], ['Type', label.accountType[d.accountType] ?? 'Not set'],
      ['Status', label.status[d.status]],
      ['Sign-in phone (private)', d.loginPhone ? ui.h('a', { href: `tel:${d.loginPhone}`, text: d.loginPhone }) : 'None'],
      ['Sign-in email', d.loginEmail ?? 'None'],
      ['Public contact numbers', phones], ['Public email', d.contactEmail ?? 'None'], ['Address', d.addressLine ?? 'None'],
      ['CAC number', d.cacNumber ?? 'None'],
      ['Services', d.categories.map((s) => catName[s] ?? s).join(', ') || 'None'],
      ['Where they work', where], ['Availability', `${when}${a.emergencyCallouts ? '. Accepts emergency call-outs.' : ''}`],
      ['Description', d.description || 'None'],
    ];
    if (d.reviewMessage) rows.push(['Last decision', d.reviewMessage]);
    if (d.verificationMethod) rows.push(['Verified by', METHODS[d.verificationMethod] ?? d.verificationMethod]);
    return ui.h('dl', { class: 'facts' }, rows.map(([k, v]) => [ui.h('dt', { text: k }), ui.h('dd', {}, v)]));
  }

  const select = (id, options, text) => [
    ui.h('label', { for: id, text }),
    ui.h('select', { id }, Object.entries(options).map(([value, name]) => ui.h('option', { value, text: name }))),
  ];

  async function act(id, kind, body, done) {
    try {
      await api.post(`/admin/providers/${id}/${kind}`, body, { auth: true });
      await openDetail(id, false);
      ui.say(notice, 'ok', done);
    } catch (err) {
      ctx.fail(err, notice);
    }
  }

  function actions(d) {
    const box = ui.h('div', {});
    if (d.status === 'pending_review') {
      box.append(ui.h('h2', { text: 'Decide' }), ...select('method', METHODS, 'How did you verify this provider?'),
        ui.h('button', { class: 'btn', id: 'approve', type: 'button', text: 'Approve provider',
          onclick: () => act(d.id, 'approve', { method: $('method').value }, 'Provider approved. They are now verified.') }),
        ...select('reject-reason', REJECT, 'Or send it back. What needs fixing?'),
        ui.h('button', { class: 'btn btn-quiet', id: 'reject', type: 'button', text: 'Send back to provider',
          onclick: () => act(d.id, 'reject', { reason: $('reject-reason').value }, 'Sent back to the provider.') }));
    }
    if (['draft', 'pending_review', 'verified'].includes(d.status)) {
      const confirm = ui.h('div', { id: 'suspend-confirm', hidden: true },
        ui.h('p', { text: 'Suspend this profile? The provider will not be able to edit or submit it.' }),
        ui.h('button', { class: 'btn btn-danger', id: 'suspend-yes', type: 'button', text: 'Yes, suspend',
          onclick: () => act(d.id, 'suspend', { reason: $('suspend-reason').value }, 'Profile suspended.') }),
        ui.h('button', { class: 'btn btn-quiet', type: 'button', text: 'Cancel', onclick: () => { confirm.hidden = true; } }));
      box.append(ui.h('h2', { text: 'Suspend' }), ...select('suspend-reason', SUSPEND, 'Why?'),
        ui.h('button', { class: 'btn btn-quiet', id: 'suspend', type: 'button', text: 'Suspend profile', onclick: () => { confirm.hidden = false; } }), confirm);
    }
    if (d.status === 'suspended') {
      box.append(ui.h('h2', { text: 'Suspended' }),
        ui.h('button', { class: 'btn', id: 'reinstate', type: 'button', text: 'Reinstate for review',
          onclick: () => act(d.id, 'reinstate', {}, 'Profile reinstated. It is waiting for review.') }));
    }
    return box;
  }

  async function openDetail(id, clearNotice = true) {
    if (clearNotice) ui.hide(notice);
    try {
      const d = await api.get(`/admin/providers/${id}`, { auth: true });
      ui.clear($('detail'));
      $('detail').append(ui.h('h2', { text: d.displayName }), facts(d), actions(d));
      $('list-view').hidden = true;
      $('detail-view').hidden = false;
      $('detail').querySelector('h2').setAttribute('tabindex', '-1');
      $('detail').querySelector('h2').focus();
    } catch (err) {
      ctx.fail(err, notice);
    }
  }

  $('back').addEventListener('click', () => { $('detail-view').hidden = true; $('list-view').hidden = false; loadList(true); });
  $('status-filter').addEventListener('change', () => loadList(true));
  $('more').addEventListener('click', () => loadList(false));
  await loadList(true);
  const asked = new URLSearchParams(ctx.win.location.search).get('provider');
  if (/^[a-f0-9]{24}$/.test(asked ?? '')) await openDetail(asked); // opened from a complaint
}
