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
  let offer = null; // what the invite is for
  const opened = new Set(); // member lists left open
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
    $('sos-hint').textContent = 'Tap twice to alert everyone in your circles and clusters.';
  }
  async function sendPosition() {
    const { point, accuracy } = await readPosition(geo);
    await api.put('/me/alert/position', { position: point }, auth);
    $('sharing').textContent = `The people you alerted can see where you are, to within about ${accuracy} metres. It updates while this page is open.`;
    if (state?.myAlert) state.myAlert.position = point;
    drawTextLinks();
  }
  const noPosition = () => { $('sharing').textContent = 'Your location is not being shared. Allow location for this page, or tell someone where you are.'; };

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
  $('safe').addEventListener('click', () => act('/me/alert/safe', {}, 'Alert ended. Everyone you alerted can see that you are safe, and your location has been removed.'));
  $('check-in').addEventListener('click', () => act('/me/check-in', {}, 'Your circles and clusters can see that you are OK.'));

  // ---- drawing ----
  const others = () => {
    const seen = new Map();
    const groups = [...state.circles].sort((a, b) => (a.kind === 'cluster') - (b.kind === 'cluster')); // the closest people first
    for (const c of groups) for (const m of c.members) if (!m.isYou && !seen.get(m.id)?.phone) seen.set(m.id, m);
    return [...seen.values()]; // someone may be in two groups, with a number in only one
  };
  /** Says exactly how far the messages got, so nobody waits for one that was never sent. */
  function drawTexts() {
    const { state: how, texted, emailed } = state.myAlert.texts;
    const all = others().length;
    const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
    let done;
    if (emailed) done = [`We ${texted ? `texted ${texted} and ` : ''}emailed ${emailed} of ${people(all)}.`, ' Messages can be missed, so call someone now.'];
    else if (texted >= all) done = [`We texted ${people(texted)} in your circles.`, ' Texts can be slow, so call someone too.'];
    else done = [texted ? `We could only text ${texted} of ${all} people.` : 'We could not text your circle.', ' Text or call someone now.'];
    const words = {
      off: ['Text or call someone now.', ' They may not have SOSemergency open.'],
      sending: ['Alerting your people now...', ' Call someone too.'],
      done,
    }[how];
    ui.clear($('texts'));
    $('texts').append(ui.h('strong', { text: words[0] }), words[1]);
  }
  /** The person's own phone can always send too: one tap opens a ready message. A short list, so "I am safe" stays in reach. */
  function drawTextLinks() {
    const at = state.myAlert?.position;
    const me = state.circles[0]?.members.find((m) => m.isYou)?.name ?? '';
    const words = `SOS from ${me}. I need help now.${at ? ` I am here: ${mapLink(at)}` : ''} Please call me, or 112 if you cannot reach me.`;
    ui.clear($('reach'));
    $('reach').append(...others().filter((m) => m.phone).slice(0, 8).map((m) => ui.h('li', { class: 'row' }, ui.h('strong', { text: m.name }),
      ui.h('div', { class: 'actions' }, callButtons(ui, m.name, [m.phone]),
        ui.h('a', { class: 'btn btn-quiet touch-only', href: `sms:${m.phone}?&body=${encodeURIComponent(words)}`, 'aria-label': `Text ${m.name}`, text: 'Text' }),
        ui.h('a', { class: 'btn btn-quiet', href: `https://wa.me/${m.phone.replace('+', '')}?text=${encodeURIComponent(words)}`, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `WhatsApp ${m.name}`, text: 'WhatsApp' })))));
  }

  const answers = (list) => list.map((r) => ui.h('p', {}, ui.h('strong', { text: r.isYou ? 'You' : r.name }),
    { coming: ` said: I am coming. ${ago(r.at)}.`, called: ` called 112 for this ${ago(r.at)}.` }[r.response] ?? ` saw this ${ago(r.at)}.`));

  const alertCard = (a) => ui.h('li', { class: 'card card-alert' },
    ui.h('div', { class: 'card-head' }, ui.h('h3', { text: `${a.name} needs help` })),
    ui.h('p', { class: 'hint', text: `Sent ${ago(a.createdAt)}, to ${a.from.join(', ')}` }), a.note && ui.h('p', { text: a.note }),
    ui.h('p', { text: a.position ? `Location updated ${ago(a.position.at)}.` : 'No location shared. Call them.' }), answers(a.responses),
    ui.h('p', { class: 'notice notice-error', text: 'Call 112 for them now. Do not go there to attempt a rescue, and do not post about it: that could put them in more danger.' }),
    ui.h('div', { class: 'actions' }, ui.h('a', { class: 'btn btn-danger', href: 'tel:112', text: 'Call 112' }), a.phone && callButtons(ui, a.name, [a.phone]),
      a.position && ui.h('a', { class: 'btn', href: mapLink(a.position), target: '_blank', rel: 'noopener noreferrer', text: 'Open map' }),
      button('I have called 112', () => act(`/circle-alerts/${a.id}/respond`, { response: 'called' }, 'Everyone in this alert can see that you called 112.'), { 'data-action': 'called' }),
      a.trusted && button('I am coming', () => act(`/circle-alerts/${a.id}/respond`, { response: 'coming' }, `${a.name} can see that you are coming.`), { 'data-action': 'coming' }),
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

  const inviteBox = (c, hint, words) => links[c.id] && ui.h('div', {},
    ui.h('label', { for: `invite-${c.id}`, text: c.kind === 'cluster' ? 'Send this link to people in your cluster' : 'Send this link to someone you trust' }),
    ui.h('input', { id: `invite-${c.id}`, readonly: true, value: links[c.id] }), ui.h('p', { class: 'hint', text: hint }),
    ui.h('a', { class: 'btn btn-small', target: '_blank', rel: 'noopener noreferrer', text: 'Send on WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${words}: ${links[c.id]}`)}` }));
  const inviteButton = (c, text) => ui.h('div', { class: 'actions' }, button(links[c.id] ? 'Make a new link' : text, () => makeInvite(c), { style: 'btn-small', 'data-action': 'invite' }));
  const removeButton = (c, m) => confirmed('Remove', `Remove ${m.name} from ${c.name}?`, 'Yes, remove',
    () => act(`/me/circles/${c.id}/remove`, { memberId: m.id }, 'Removed.'), { 'aria-label': `Remove ${m.name}` });
  const unchecked = (m) => m.phone && !m.phoneChecked && ui.h('p', { class: 'hint', text: 'Number not checked' });

  const circleCard = (c) => ui.h('section', { class: 'circle' }, ui.h('h3', { text: c.name }),
    ui.h('ul', { class: 'list' }, c.members.map((m) => ui.h('li', { class: 'row' },
      ui.h('div', {}, ui.h('strong', { text: m.isYou ? `${m.name} (you)` : m.name }),
        ui.h('span', { class: 'hint', text: m.checkedInAt ? `OK ${ago(m.checkedInAt)}` : 'No check-in yet' }), !m.isYou && unchecked(m)),
      !m.isYou && ui.h('div', { class: 'actions' }, m.phone && callButtons(ui, m.name, [m.phone]), c.isOwner && removeButton(c, m))))),
    inviteBox(c, 'It works for 48 hours. Anyone with it can join and see names and numbers. Making a new link switches it off.', `Join my BangaSOS circle "${c.name}" on SOSemergency`),
    c.isOwner && inviteButton(c, 'Invite someone'),
    confirmed('Leave circle', `Leave ${c.name}? You will no longer see each other's alerts.`, 'Yes, leave', () => act(`/me/circles/${c.id}/leave`, {}, 'You left the circle.')));

  // ---- clusters: a street, estate, school or workplace ----
  const clusterMember = (c, m) => ui.h('li', { class: 'row' },
    ui.h('div', {}, ui.h('strong', { text: m.isYou ? `${m.name} (you)` : m.name }), m.isLeader && ui.h('span', { class: 'badge', text: 'Leader' }), !m.isYou && unchecked(m)),
    !m.isYou && ui.h('div', { class: 'actions' }, m.phone && callButtons(ui, m.name, [m.phone]),
      c.isOwner && button(m.isLeader ? 'Stop being leader' : 'Make leader', () => act(`/me/circles/${c.id}/leaders`, { memberId: m.id, leader: !m.isLeader }, 'Saved.'),
        { style: 'btn-quiet btn-small', 'data-action': 'leader', 'aria-label': `${m.isLeader ? 'Stop' : 'Make'} ${m.name} ${m.isLeader ? 'being ' : ''}a leader` }),
      (c.isOwner || (c.isLeader && !m.isLeader)) && removeButton(c, m)));

  function memberList(c) {
    const list = ui.h('details', {}, ui.h('summary', { text: `${c.members.length} ${c.members.length === 1 ? 'member' : 'members'}` }),
      ui.h('ul', { class: 'list' }, [...c.members].sort((a, b) => b.isLeader - a.isLeader).map((m) => clusterMember(c, m))));
    list.open = opened.has(c.id);
    list.addEventListener('toggle', () => { if (list.open) opened.add(c.id); else opened.delete(c.id); });
    return list;
  }

  const waitingList = (c) => ui.h('div', { class: 'notice notice-info' }, ui.h('h4', { text: 'Waiting for you to approve' }),
    ui.h('p', { text: 'Call each person first. Everyone you approve will see where members are during an alert, so never approve someone you cannot confirm.' }),
    ui.h('ul', { class: 'list' }, c.pending.map((p) => ui.h('li', { class: 'row' },
      ui.h('div', {}, ui.h('strong', { text: p.name }), ui.h('span', { class: 'hint', text: `Asked ${ago(p.askedAt)}` }), unchecked(p)),
      ui.h('div', { class: 'actions' }, p.phone && callButtons(ui, p.name, [p.phone]),
        confirmed('Approve', `Have you confirmed who ${p.name} is?`, 'Yes, approve', () => act(`/me/circles/${c.id}/approve`, { memberId: p.id }, `${p.name} is now in ${c.name}.`), { 'data-action': 'approve', 'aria-label': `Approve ${p.name}` }),
        button('Decline', () => act(`/me/circles/${c.id}/decline`, { memberId: p.id }, 'Declined. They have not been told.'), { style: 'btn-quiet btn-small', 'data-action': 'decline', 'aria-label': `Decline ${p.name}` }))))));

  const clusterCard = (c) => ui.h('section', { class: 'circle' },
    ui.h('div', { class: 'card-head' }, ui.h('h3', { text: c.name }), c.isLeader && ui.h('span', { class: 'badge badge-pending_review', text: 'You are a leader' })),
    c.pending?.length > 0 && waitingList(c), memberList(c),
    inviteBox(c, 'It works for 14 days. People who open it ask to join, and a leader approves each one. Making a new link switches it off.', `Ask to join our security cluster "${c.name}" on SOSemergency`),
    c.isLeader && inviteButton(c, 'Invite people'),
    confirmed('Leave cluster', `Leave ${c.name}? You will no longer see each other's alerts.`, 'Yes, leave', () => act(`/me/circles/${c.id}/leave`, {}, 'You left the cluster.')));

  const waitingCard = (w) => ui.h('section', { class: 'circle' }, ui.h('h3', { text: w.name }),
    ui.h('p', { text: 'Waiting for a leader to approve you. They may call you first. Until then nobody in this cluster sees your alerts.' }),
    button('Stop asking', () => act(`/me/circles/${w.id}/leave`, {}, 'You are no longer asking to join.'), { style: 'btn-quiet btn-small' }));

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
    let how = 'People see it while SOSemergency is open on their phone. After you send it, text or call them too.';
    if (state.textsOn) how = 'We text everyone in your circles at once.';
    else if (state.emailOn) how = 'We email people who signed up by email. After you send it, call someone too.';
    $('sos-how').textContent = `${how} Everyone in your circles and clusters will see where you are. In danger, call 112 first.`;
    ui.clear($('alerts'));
    $('alerts').append(...state.alerts.map(alertCard));
    $('alerts-section').hidden = !state.alerts.length;
    $('check-in-box').hidden = !reachable;
    ui.clear($('circles'));
    const [clusters, circles] = [state.circles.filter((c) => c.kind === 'cluster'), state.circles.filter((c) => c.kind !== 'cluster')];
    $('circles').append(...circles.map(circleCard));
    ui.clear($('clusters'));
    $('clusters').append(...clusters.map(clusterCard), ...state.waiting.map(waitingCard));
    const joining = Boolean(invite && offer);
    $('join-form').hidden = !joining;
    $('start-form').hidden = joining || circles.length >= 5;
    $('cluster-form').hidden = joining || clusters.length + state.waiting.length >= 3;
    $('phone-form').hidden = Boolean(state.you.phone);
    doc.title = `${state.alerts.length ? `(${state.alerts.length}) SOS - ` : ''}BangaSOS - SOSemergency`;
  }

  // ---- forms ----
  $('start-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const [name, yourName] = [$('circle-name').value.trim(), $('start-name').value.trim()];
    if (!name || !yourName) { ui.say(notice, 'error', 'Enter a name for the circle, and your own name.'); return; }
    if (await act('/me/circles', { name, yourName }, 'Circle started. Now invite someone you trust.')) $('start-form').reset();
  });
  $('cluster-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const [name, yourName] = [$('cluster-name').value.trim(), $('leader-name').value.trim()];
    if (!name || !yourName) { ui.say(notice, 'error', 'Enter a name for the cluster, and your own name.'); return; }
    if (await act('/me/circles', { name, yourName, kind: 'cluster' }, 'Cluster created. You are its leader. Now invite people.')) $('cluster-form').reset();
  });
  $('phone-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.put('/me/contact-phone', { phone: $('my-phone').value.trim() }, auth);
      ui.say(notice, 'ok', 'Your number is saved. Your people can now call you.');
      await refresh();
    } catch (err) { ctx.fail(err, notice); }
  });
  /** Says who will see their location before they agree, because a cluster is much bigger than a circle. */
  async function readInvite() {
    if (!invite) return;
    try {
      offer = await api.post('/me/circles/preview', { code: invite }, auth);
    } catch (err) {
      invite = null;
      ctx.fail(err, notice);
      return;
    }
    const cluster = offer.kind === 'cluster';
    $('join-title').textContent = cluster ? `Ask to join the cluster "${offer.name}"` : `You have been invited to the circle "${offer.name}"`;
    $('join-about').textContent = cluster
      ? 'A leader will check who you are and may call you. If you raise an alert, every member of this cluster will see your name, your number and where you are, until you end it. Only leaders see your number at other times.'
      : 'People in it will see your name and mobile number, and your location only while you have a live alert. We may text you when one of them needs help.';
    $('join-go').textContent = cluster ? 'Ask to join' : 'Join circle';
  }
  $('join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const yourName = $('join-name').value.trim();
    if (!yourName) { ui.say(notice, 'error', 'Enter your name.'); return; }
    const code = invite;
    invite = null;
    if (!(await act('/me/circles/join', { code, yourName }, offer.kind === 'cluster' ? 'Your request was sent. A leader must approve you first.' : 'You are in.'))) { invite = code; return; }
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
  await readInvite();
  await refresh();
  if (state?.myAlert) sendPosition().catch(noPosition); // came back to the page during a live alert
  ctx.every(10_000, refresh);
  ctx.every(30_000, () => { if (state?.myAlert) sendPosition().catch(noPosition); });
}
