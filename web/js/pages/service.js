import { callButtons, loadPlaces } from '../places.js';
import { label } from '../ui.js';

export async function init(ctx) {
  const { doc, ui, api, win } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');

  function openReport(open) {
    $('report-form').hidden = !open;
    $('report').hidden = open;
    $('report').setAttribute('aria-expanded', String(open));
    (open ? $('report-title') : $('report')).focus();
  }
  $('reason').append(ui.h('option', { value: '', text: 'Choose one' }), ...Object.entries(label.complaint).map(([value, text]) => ui.h('option', { value, text })));
  $('report').addEventListener('click', () => openReport(true));
  $('report-cancel').addEventListener('click', () => openReport(false));
  $('report-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { reason: $('reason').value, details: $('report-details').value.trim() };
    if (!body.reason) { ui.say(notice, 'error', 'Choose what happened.'); $('reason').focus(); return; }
    const phone = $('report-phone').value.trim();
    if (phone) body.phone = phone;
    ui.busy($('report-send'), true);
    try {
      await api.post(`/providers/${id}/report`, body);
      $('report-form').reset();
      openReport(false);
      ui.say(notice, 'ok', 'Thank you. Our staff will look into this.');
    } catch (err) { ctx.fail(err, notice); } finally { ui.busy($('report-send'), false); }
  });

  const id = new URLSearchParams(win.location.search).get('id') ?? '';
  try {
    if (!/^[a-f0-9]{24}$/.test(id)) throw Object.assign(new Error('That link is not complete. Please go back to search.'), { status: 0 });
    const [places, p] = await Promise.all([loadPlaces(ctx), api.get(`/providers/${id}`)]);
    $('name').textContent = p.displayName;
    doc.title = `${p.displayName} - SOSemergency`;
    const rows = [
      ['Services', p.categories.map(places.category).join(', ')], ['Where they work', places.coverage(p.coverage)],
      ['Open', places.hours(p.availability)], ['Address', p.addressLine],
      ['Email', p.contactEmail && ui.h('a', { href: `mailto:${p.contactEmail}`, text: p.contactEmail })],
      ['About', p.description],
    ].filter(([, v]) => v);
    $('service').append(
      ui.h('p', {}, ui.h('span', { class: `badge ${p.openNow ? 'badge-verified' : ''}`, text: p.openNow ? 'Open now' : 'Closed now' }), ' ',
        p.kind === 'listing' ? ui.h('span', { class: 'badge', text: 'Public service' }) : ui.h('span', { class: 'badge badge-verified', text: 'Checked by SOSemergency' }), ' ',
        p.isDemo && ui.h('span', { class: 'badge badge-suspended', text: 'Demo, not real' })),
      ui.h('div', { class: 'actions' }, callButtons(ui, p.displayName, p.contactPhones),
        p.kind !== 'listing' && ui.h('a', { class: 'btn btn-quiet', href: `request.html?provider=${p.id}`, text: 'Send a request' })),
      ui.h('dl', { class: 'facts' }, rows.map(([k, v]) => [ui.h('dt', { text: k }), ui.h('dd', {}, v)])),
    );
    $('report-section').hidden = false;
    if (win.location.hash === '#report') openReport(true);
  } catch (err) {
    ctx.fail(err, notice);
  }
}
