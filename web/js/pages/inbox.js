import { label } from '../ui.js';
import { ago, callButtons, loadPlaces } from '../places.js';
import { mapLink } from '../geo.js';

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  if (!ctx.require(['provider'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  let places;
  let last = '';

  async function act(button, id, action, message) {
    ui.busy(button, true);
    try {
      await api.post(`/providers/me/requests/${id}/${action}`, {}, { auth: true });
      ui.say(notice, 'ok', message);
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy(button, false);
    }
    await refresh();
  }
  const button = (r, action, text, message, style = '') => ui.h('button', {
    class: `btn ${style}`, type: 'button', 'data-action': action, 'aria-label': `${text}: ${places.category(r.category)}, ${places.place(r)}`, text,
    onclick: (e) => act(e.currentTarget, r.id, action, message),
  });

  const summary = (r, when) => [
    ui.h('div', { class: 'card-head' }, ui.h('h3', { text: places.category(r.category) }),
      r.chosenForYou && ui.h('span', { class: 'badge badge-pending_review', text: 'Sent to you only' })),
    ui.h('p', { text: places.place(r) }), ui.h('p', { class: 'hint', text: when }), r.details && ui.h('p', { text: r.details }),
  ];

  function acceptedCard(r) {
    const c = r.customer;
    const map = c.position && ui.h('a', {
      class: 'btn btn-quiet', target: '_blank', rel: 'noopener noreferrer', text: 'Open map',
      href: mapLink(c.position),
    });
    return ui.h('li', { class: 'card' }, summary(r, `Accepted ${ago(r.acceptedAt)}`),
      ui.h('p', {}, ui.h('strong', { text: c.name ?? 'Customer' }), c.landmark ? `. ${c.landmark}` : ''),
      ui.h('div', { class: 'actions' }, callButtons(ui, c.name ?? 'the customer', [c.phone]), map,
        button(r, 'complete', 'Mark finished', 'Marked as finished.', 'btn-quiet'),
        button(r, 'release', 'I cannot come', 'Given back. Other providers can now accept it. Please also tell the customer.', 'btn-quiet')));
  }

  function draw(box) {
    if (JSON.stringify(box) === last) return; // nothing changed: leave the page and focus alone
    last = JSON.stringify(box);
    const fill = (id, rows, card) => { ui.clear($(id)); $(id).append(...rows.map(card)); $(`${id}-section`).hidden = !rows.length; };
    fill('accepted', box.accepted, acceptedCard);
    fill('open', box.open, (r) => ui.h('li', { class: 'card' }, summary(r, `Sent ${ago(r.createdAt)}`),
      ui.h('div', { class: 'actions' }, button(r, 'accept', 'Accept and see number', 'You accepted. Call the customer now.', 'btn-danger'))));
    fill('closed', box.closed, (r) => ui.h('li', { class: 'row' },
      ui.h('div', {}, ui.h('strong', { text: places.category(r.category) }), ui.h('span', { class: 'hint', text: `${places.place(r)}, ${ago(r.createdAt)}` })),
      ui.h('span', { class: 'badge', text: label.request[r.status] })));
    $('open-section').hidden = !box.receiving;
    $('open-empty').hidden = box.open.length > 0;
    $('live').textContent = box.receiving
      ? `${box.open.length || 'No'} ${box.open.length === 1 ? 'request' : 'requests'} waiting.`
      : 'You will receive requests once your profile is verified. Check your profile to see its status.';
    doc.title = `${box.open.length ? `(${box.open.length}) ` : ''}Requests for you - SOSemergency`;
  }

  const refresh = async () => {
    try { draw(await api.get('/providers/me/requests', { auth: true })); } catch (err) { ctx.fail(err, notice); }
  };
  try { places = await loadPlaces(ctx); } catch (err) { ctx.fail(err, notice); return; }
  await refresh();
  ctx.every(15_000, refresh);
}
