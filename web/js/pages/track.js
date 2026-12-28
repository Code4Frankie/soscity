import { ago, callButtons, loadPlaces, providerCard } from '../places.js';

const HEADING = {
  open: 'Waiting for a provider', accepted: 'Help has been accepted', completed: 'This request is finished',
  cancelled: 'You cancelled this request', expired: 'Nobody has answered',
};

export async function init(ctx) {
  const { doc, ui, api, win } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  const token = (win.location.hash ?? '').slice(1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    ui.say(notice, 'error', 'That tracking link is not complete. Open the full link, or send a new request.');
    $('request').append(ui.h('a', { class: 'btn', href: 'request.html', text: 'Send a request' }));
    return;
  }

  let places;
  let last = '';
  let listed = false;

  async function act(path, message) {
    try {
      const r = await api.post(path, { token });
      await draw(r);
      ui.say(notice, 'ok', message);
    } catch (err) {
      ctx.fail(err, notice);
      await refresh();
    }
  }

  async function showCallList(r) {
    const wanted = r.status === 'open' || r.status === 'expired';
    $('call-section').hidden = !wanted || !$('call-list').children.length;
    if (!wanted || listed) return;
    listed = true;
    const page = await api.get(`/providers?${new URLSearchParams({ category: r.category, city: r.city, area: r.area, limit: '10' })}`);
    const openFirst = [...page.items].sort((a, b) => Number(b.openNow) - Number(a.openNow));
    $('call-list').append(...openFirst.map((p) => providerCard(ui, places, p)));
    $('call-section').hidden = page.items.length === 0;
  }

  function cancelBox() {
    const confirm = ui.h('div', { id: 'cancel-confirm', hidden: true },
      ui.h('p', { text: 'Cancel this request? Providers will stop seeing it.' }),
      ui.h('button', { class: 'btn btn-danger', id: 'cancel-yes', type: 'button', text: 'Yes, cancel it', onclick: () => act('/requests/cancel', 'Request cancelled.') }),
      ui.h('button', { class: 'btn btn-quiet', type: 'button', text: 'Keep it', onclick: () => { confirm.hidden = true; } }));
    return [ui.h('button', { class: 'btn btn-quiet', id: 'cancel', type: 'button', text: 'Cancel request', onclick: () => { confirm.hidden = false; } }), confirm];
  }

  /** Only says people were alerted when a text or email really went out. */
  function waitingText(r) {
    if (r.sentToOne) return r.alerted ? 'We alerted the provider you chose.' : 'We sent this to the provider you chose. They will see it when they next check SOSemergency.';
    return r.alerted ? `We alerted ${r.alerted} ${r.alerted === 1 ? 'provider' : 'providers'} who can help in your area. The one who accepts will call you.`
      : 'Providers who cover your area can see this when they check SOSemergency. The one who accepts will call you.';
  }
  const reportLink = (r) => ui.h('p', {}, ui.h('a', { href: `service.html?id=${r.provider.id}#report`, text: `Report a problem with ${r.provider.displayName}` }));

  async function draw(r) {
    if (JSON.stringify(r) === last) return; // nothing changed: leave focus and any open question alone
    last = JSON.stringify(r);
    $('state').textContent = HEADING[r.status];
    $('live').textContent = `${places.category(r.category)} in ${places.place(r)}. Sent ${ago(r.createdAt)}.`;
    const box = $('request');
    ui.clear(box);
    if (r.category === 'kidnapped-missing' && !['completed', 'cancelled'].includes(r.status)) {
      box.append(ui.h('p', { class: 'notice notice-error', text: 'This does not reach the police. Call 112 or go to the nearest police station now.' }));
    }
    if (r.status === 'open') {
      box.append(ui.h('p', { text: waitingText(r) }),
      ui.h('p', { text: 'Keep this page open. It updates by itself.' }));
      if (r.sentToOne) {
        box.append(ui.h('button', { class: 'btn', id: 'widen', type: 'button', text: 'Offer it to everyone nearby',
          onclick: () => act('/requests/widen', 'Your request is now offered to every provider who covers your area.') }));
      }
      box.append(...cancelBox());
    }
    if (r.status === 'accepted' && r.provider) {
      box.append(ui.h('p', {}, ui.h('strong', { text: r.provider.displayName }), ' accepted your request and has your number. If they do not call soon, call them.'),
        ui.h('div', { class: 'actions' }, callButtons(ui, r.provider.displayName, r.provider.contactPhones)), ...cancelBox(), reportLink(r));
    }
    if (r.status === 'accepted' && r.providerUnavailable) {
      box.append(ui.h('p', { text: 'The provider who accepted is no longer on SOSemergency. Please cancel this request and send a new one.' }), ...cancelBox());
    }
    if (r.status === 'expired') box.append(ui.h('p', { text: 'Your request was open for 2 hours and no provider accepted it. Call one below, or send it again.' }));
    if (!['open', 'accepted'].includes(r.status)) {
      const again = new URLSearchParams({ category: r.category, city: r.city, area: r.area });
      box.append(ui.h('a', { class: 'btn', href: `request.html?${again}`, text: 'Send a new request' }));
      if (r.provider) box.append(reportLink(r));
    }
    await showCallList(r);
  }

  const refresh = async () => {
    try { await draw(await api.post('/requests/track', { token })); } catch (err) {
      if (err.status === 404) ui.say(notice, 'error', 'We could not find this request. It may have been deleted after 30 days.');
      else ctx.fail(err, notice);
    }
  };

  try { places = await loadPlaces(ctx); } catch (err) { ctx.fail(err, notice); return; }
  await refresh();
  if (win.setTimeout) win.setTimeout(refresh, 4000); // by then we know who was alerted
  ctx.every(15_000, refresh);
}
