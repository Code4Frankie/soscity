import { ago, callButtons } from '../places.js';
import { mapLink, readPosition } from '../geo.js';

const ARMED_MS = 6000;
const INVITE = /^#join=([A-Za-z0-9_-]{43})$/;

export async function init(ctx) {
  const { doc, ui, api, win } = ctx;
  const $ = (id) => doc.getElementById(id);
  if (!ctx.require(['customer'])) return;
  const notice = $('notice');
  const auth = { auth: true };
  const geo = win.navigator?.geolocation;
  let state = null;
  let last = '';
  let armed = null;
  const face = [...$('sos').childNodes]; // the words on the button, put back after "Tap again"
  let invite = INVITE.exec(win.location.hash ?? '')?.[1] ?? null;
  const links = {}; // invite links made on this visit, by circle

  /** Every action answers with the whole picture, so there is one way to redraw. */
  async function act(path, body, message) {
    try {
      draw(await api.post(path, body, auth));
      if (message) ui.say(notice, 'ok', message);
      return true;
    } catch (err) {
      ctx.fail(err, notice);
      return false;
    }
  }
  const button = (text, onclick, { style = 'btn-quiet', ...props } = {}) => ui.h('button', { class: `btn ${style}`, type: 'button', text, onclick, ...props });

  // ---- the BangaSOS button: one tap arms it, the next sends ----
  function disarm() {
    clearTimeout(armed);
    armed = null;
    $('sos').replaceChildren(...face);
    $('sos').classList.remove('sos-armed');
    $('sos-hint').textContent = 'Tap twice to alert everyone in your circles.';
  }
  async function sendPosition() {
    const { point, accuracy } = await readPosition(geo);
    await api.put('/me/alert/position', { position: point }, auth);
    $('sharing').textContent = `Your circle can see where you are, to within about ${accuracy} metres. It updates while this page is open.`;
    if (state?.myAlert) state.myAlert.position = point;
    drawTextLinks();
  }
  const noPosition = () => { $('sharing').textContent = 'Your location is not being shared. Allow location for this page, or tell your circle where you are.'; };

  $('sos').addEventListener('click', async () => {
    ui.hide(notice);
    if (!armed) {
      $('sos').textContent = 'Tap again to send';
      $('sos').classList.add('sos-armed');
      $('sos-hint').textContent = 'Nothing has been sent yet.';
      armed = setTimeout(disarm, ARMED_MS);
      armed.unref?.();
      return;
    }
    disarm();
    ui.busy($('sos'), true);
    // The alert goes first and the location follows: a slow or refused location must not hold it up.
    if (await act('/me/alert', {})) {
      sendPosition().catch(noPosition);
      win.setTimeout?.(refresh, 3000); // by then we know how the texts went
    }
    ui.busy($('sos'), false);
  });
  $('safe').addEventListener('click', () => act('/me/alert/safe', {}, 'Alert ended. Your circle can see that you are safe, and your location has been removed.'));
  $('check-in').addEventListener('click', () => act('/me/check-in', {}, 'Your circles can see that you are OK.'));

  // ---- drawing ----
  const others = () => {
    const seen = new Map();
    for (const c of state.circles) for (const m of c.members) if (!m.isYou && !seen.has(m.id)) seen.set(m.id, m);
    return [...seen.values()];
  };
  /** Says exactly how far the texts got, so nobody waits for a message that was never sent. */
  function drawTexts() {
    const { state: how, texted } = state.myAlert.texts;
    const all = others().length;
    const words = {
      off: ['Text or call someone now.', ' They may not have SOSemergency open.'],
      sending: ['Texting your circle now...', ' Call someone too.'],
      done: texted >= all ? [`We texted ${texted} ${texted === 1 ? 'person' : 'people'} in your circles.`, ' Texts can be slow, so call someone too.']
        : [texted ? `We could only text ${texted} of ${all} people.` : 'We could not text your circle.', ' Text or call someone now.'],
    }[how];
    ui.clear($('texts'));
    $('texts').append(ui.h('strong', { text: words[0] }), words[1]);
  }
  /** The person's own phone can always send too: one tap opens a ready message. */
  function drawTextLinks() {
    const at = state.myAlert?.position;
    const me = state.circles[0]?.members.find((m) => m.isYou)?.name ?? '';
    const words = `SOS from ${me}. I need help now.${at ? ` I am here: ${mapLink(at)}` : ''} Please call me, or 112 if you cannot reach me.`;
    ui.clear($('reach'));
    $('reach').append(...others().map((m) => ui.h('li', { class: 'row' }, ui.h('strong', { text: m.name }),
      ui.h('div', { class: 'actions' }, callButtons(ui, m.name, [m.phone]),
        ui.h('a', { class: 'btn btn-quiet touch-only', href: `sms:${m.phone}?&body=${encodeURIComponent(words)}`, 'aria-label': `Text ${m.name}`, text: 'Text' }),
        ui.h('a', { class: 'btn btn-quiet', href: `https://wa.me/${m.phone.replace('+', '')}?text=${encodeURIComponent(words)}`, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `WhatsApp ${m.name}`, text: 'WhatsApp' })))));
  }

  const answers = (list) => list.map((r) => ui.h('p', {}, ui.h('strong', { text: r.isYou ? 'You' : r.name }),
    r.response === 'coming' ? ` said: I am coming. ${ago(r.at)}.` : ` saw this ${ago(r.at)}.`));

  const alertCard = (a) => ui.h('li', { class: 'card card-alert' },
    ui.h('div', { class: 'card-head' }, ui.h('h3', { text: `${a.name} needs help` })),
    ui.h('p', { class: 'hint', text: `Sent ${ago(a.createdAt)}` }), a.note && ui.h('p', { text: a.note }),
    ui.h('p', { text: a.position ? `Location updated ${ago(a.position.at)}.` : 'No location shared. Call them.' }), answers(a.responses),
    ui.h('div', { class: 'actions' }, callButtons(ui, a.name, [a.phone]),
      a.position && ui.h('a', { class: 'btn', href: mapLink(a.position), target: '_blank', rel: 'noopener noreferrer', text: 'Open map' }),
      button('I am coming', () => act(`/circle-alerts/${a.id}/respond`, { response: 'coming' }, `${a.name} can see that you are coming.`), { 'data-action': 'coming' }),
      button('I have seen this', () => act(`/circle-alerts/${a.id}/respond`, { response: 'seen' }, `${a.name} can see that you know.`))));

  /** Leaving and removing ask first. */
  function confirmed(text, question, yes, run, props) {
    const box = ui.h('div', { hidden: true }, ui.h('p', { text: question }),
      button(yes, run, { style: 'btn-danger btn-small', 'data-action': 'confirm' }), button('Cancel', () => { box.hidden = true; }, { style: 'btn-quiet btn-small' }));
    return [button(text, () => { box.hidden = false; }, { style: 'btn-quiet btn-small', ...props }), box];
  }

  async function makeInvite(circle) {
    try {
      const { code } = await api.post(`/me/circles/${circle.id}/invite`, {}, auth);
      links[circle.id] = `${win.location.origin ?? ''}/bangasos.html#join=${code}`;
      last = '';
      draw(state);
      $(`invite-${circle.id}`)?.select();
    } catch (err) { ctx.fail(err, notice); }
  }

  const circleCard = (c) => ui.h('section', { class: 'circle' }, ui.h('h3', { text: c.name }),
    ui.h('ul', { class: 'list' }, c.members.map((m) => ui.h('li', { class: 'row' },
      ui.h('div', {}, ui.h('strong', { text: m.isYou ? `${m.name} (you)` : m.name }),
        ui.h('span', { class: 'hint', text: m.checkedInAt ? `OK ${ago(m.checkedInAt)}` : 'No check-in yet' })),
      !m.isYou && ui.h('div', { class: 'actions' }, callButtons(ui, m.name, [m.phone]),
        c.isOwner && confirmed('Remove', `Remove ${m.name} from ${c.name}?`, 'Yes, remove',
          () => act(`/me/circles/${c.id}/remove`, { memberId: m.id }, 'Removed.'), { 'aria-label': `Remove ${m.name}` }))))),
    links[c.id] && ui.h('div', {}, ui.h('label', { for: `invite-${c.id}`, text: 'Send this link to someone you trust' }),
      ui.h('input', { id: `invite-${c.id}`, readonly: true, value: links[c.id] }),
      ui.h('p', { class: 'hint', text: 'It works for 48 hours. Anyone with it can join and see names and numbers. Making a new link switches it off.' }),
      ui.h('a', { class: 'btn btn-small', target: '_blank', rel: 'noopener noreferrer', text: 'Send on WhatsApp',
        href: `https://wa.me/?text=${encodeURIComponent(`Join my BangaSOS circle "${c.name}" on SOSemergency: ${links[c.id]}`)}` })),
    ui.h('div', { class: 'actions' }, c.isOwner && button(links[c.id] ? 'Make a new link' : 'Invite someone', () => makeInvite(c), { style: 'btn-small', 'data-action': 'invite' })),
    confirmed('Leave circle', `Leave ${c.name}? You will no longer see each other's alerts.`, 'Yes, leave', () => act(`/me/circles/${c.id}/leave`, {}, 'You left the circle.')));

  function draw(next) {
    state = next;
    const now = JSON.stringify(next);
    if (now === last) return; // nothing changed: leave typing, focus and open questions alone
    last = now;
    const reachable = others().length > 0;
    $('sos-box').hidden = !reachable || Boolean(state.myAlert);
    $('alone').hidden = reachable;
    $('mine').hidden = !state.myAlert;
    if (state.myAlert) {
      ui.clear($('answers'));
      $('answers').append(...(state.myAlert.responses.length ? answers(state.myAlert.responses) : [ui.h('p', { text: 'Nobody has answered yet.' })]));
      drawTexts();
      drawTextLinks();
    }
    $('sos-how').textContent = `${state.textsOn ? 'We text everyone in your circles at once.' : 'People see it while SOSemergency is open on their phone. After you send it, text or call them too.'} In danger, call 112 first.`;
    ui.clear($('alerts'));
    $('alerts').append(...state.alerts.map(alertCard));
    $('alerts-section').hidden = !state.alerts.length;
    $('check-in-box').hidden = !reachable;
    ui.clear($('circles'));
    $('circles').append(...state.circles.map(circleCard));
    $('join-form').hidden = !invite;
    $('start-form').hidden = Boolean(invite) || state.circles.length >= 5;
    doc.title = `${state.alerts.length ? `(${state.alerts.length}) SOS - ` : ''}BangaSOS - SOSemergency`;
  }

  // ---- forms ----
  $('start-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const [name, yourName] = [$('circle-name').value.trim(), $('start-name').value.trim()];
    if (!name || !yourName) { ui.say(notice, 'error', 'Enter a name for the circle, and your own name.'); return; }
    if (await act('/me/circles', { name, yourName }, 'Circle started. Now invite someone you trust.')) $('start-form').reset();
  });
  $('join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const yourName = $('join-name').value.trim();
    if (!yourName) { ui.say(notice, 'error', 'Enter your name.'); return; }
    const code = invite;
    invite = null;
    if (!(await act('/me/circles/join', { code, yourName }, 'You are in.'))) { invite = code; return; }
    win.history?.replaceState(null, '', 'bangasos.html'); // the invite is used: take it out of the address
  });
  $('join-skip').addEventListener('click', () => { invite = null; last = ''; draw(state); });

  const refresh = async () => { try { draw(await api.get('/me/circles', auth)); } catch (err) { ctx.fail(err, notice); } };
  $('keep-box').hidden = !ctx.session.canKeep() || ctx.session.kept();
  $('keep').addEventListener('click', () => {
    ctx.session.set(ctx.session.get(), { keep: true });
    $('keep-box').hidden = true;
    ui.say(notice, 'ok', 'You will stay signed in on this device. You can sign out from your account page.');
  });
  disarm();
  await refresh();
  if (state?.myAlert) sendPosition().catch(noPosition); // came back to the page during a live alert
  ctx.every(10_000, refresh);
  ctx.every(30_000, () => { if (state?.myAlert) sendPosition().catch(noPosition); });
}
