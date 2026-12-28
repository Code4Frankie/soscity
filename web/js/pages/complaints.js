import { label } from '../ui.js';
import { ago, callButtons } from '../places.js';

const OUTCOME = {
  no_action: 'No action needed', corrected: 'Corrected the details', warned: 'Spoke to the provider', suspended: 'Suspended the provider', other: 'Other',
};

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  if (!ctx.require(['admin'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  const auth = { auth: true };
  let cursor = null;

  async function close(id, outcome) {
    try {
      await api.post(`/admin/complaints/${id}/resolve`, { outcome }, auth);
      await load(true);
      ui.say(notice, 'ok', 'Complaint closed.');
    } catch (err) { ctx.fail(err, notice); }
  }

  function decide(c) {
    const choice = ui.h('select', { id: `outcome-${c.id}` }, Object.entries(OUTCOME).map(([value, text]) => ui.h('option', { value, text })));
    return [ui.h('label', { for: choice.id, text: 'What did you do?' }), choice,
      ui.h('button', { class: 'btn', type: 'button', 'data-action': 'close', text: 'Close complaint', onclick: () => close(c.id, choice.value) })];
  }

  const card = (c) => ui.h('li', { class: `card${c.reason === 'unsafe' && c.status === 'open' ? ' card-alert' : ''}` },
    ui.h('div', { class: 'card-head' }, ui.h('h2', { text: label.complaint[c.reason] ?? c.reason }),
      c.status === 'resolved' && ui.h('span', { class: 'badge', text: OUTCOME[c.outcome] ?? 'Closed' })),
    ui.h('p', {}, 'About ', ui.h('strong', { text: c.about.displayName ?? 'an entry that was deleted' }),
      c.about.kind === 'listing' ? ' (public service listing)' : ` (${label.status[c.about.status] ?? 'no status'})`),
    c.details && ui.h('p', { text: c.details }), ui.h('p', { class: 'hint', text: `Received ${ago(c.createdAt)}` }),
    ui.h('div', { class: 'actions' }, c.phone && callButtons(ui, 'the person who reported this', [c.phone]),
      c.about.displayName && ui.h('a', { class: 'btn btn-quiet', text: c.about.kind === 'listing' ? 'Open listings' : 'Open provider',
        href: c.about.kind === 'listing' ? 'listings.html' : `admin.html?provider=${c.about.id}` })),
    c.status === 'open' && decide(c));

  async function load(reset) {
    if (reset) { cursor = null; ui.clear($('complaints')); }
    try {
      const page = await api.get(`/admin/complaints?${new URLSearchParams({ status: $('status-filter').value, ...(cursor && { cursor }) })}`, auth);
      $('complaints').append(...page.items.map(card));
      cursor = page.nextCursor;
      $('more').hidden = !cursor;
      $('empty').hidden = $('complaints').children.length > 0;
    } catch (err) { ctx.fail(err, notice); }
  }

  $('status-filter').addEventListener('change', () => load(true));
  $('more').addEventListener('click', () => load(false));
  await load(true);
}
