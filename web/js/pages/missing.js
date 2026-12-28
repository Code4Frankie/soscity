import { loadPlaces, providerCard } from '../places.js';

const KIND = 'kidnapped-missing';

export async function init(ctx) {
  const { doc, ui, api, win, session } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  $('self').hidden = ['provider', 'admin'].includes(session.get()?.user.role); // BangaSOS is for customer accounts

  // ---- the notice: made and kept on this device only ----
  const words = () => {
    const v = (id) => $(id).value.trim();
    return [`MISSING PERSON: ${v('m-name')}${v('m-age') ? `, age ${v('m-age')}` : ''}`,
      `Last seen: ${v('m-where')}, ${v('m-when')}`,
      v('m-look') && `Description: ${v('m-look')}`,
      `If you have seen them, please call ${v('m-phone')} or 112.`,
      v('m-police') && `Police: ${v('m-police')}`,
      'Please do not put yourself in danger.'].filter(Boolean).join('\n');
  };
  const link = () => { $('m-send').setAttribute('href', `https://wa.me/?text=${encodeURIComponent($('m-text').value)}`); };
  $('notice-form').addEventListener('submit', (e) => {
    e.preventDefault();
    for (const [id, message] of [['m-name', 'Enter the name of the missing person.'], ['m-where', 'Enter where they were last seen.'],
      ['m-when', 'Enter when they were last seen.'], ['m-phone', 'Enter a number people can call.']]) {
      if (!$(id).value.trim()) { ui.say(notice, 'error', message); $(id).focus(); return; }
    }
    ui.hide(notice);
    $('m-text').value = words();
    link();
    $('m-copied').textContent = '';
    $('notice-ready').hidden = false;
    $('m-text').focus();
  });
  $('m-text').addEventListener('input', link);
  $('m-copy').addEventListener('click', async () => {
    try {
      await win.navigator.clipboard.writeText($('m-text').value);
      $('m-copied').textContent = 'Copied.';
    } catch {
      $('m-text').select();
      $('m-copied').textContent = 'Press and hold the words to copy them.';
    }
  });

  // ---- who can be reached. The advice above never depends on this loading. ----
  try {
    const [places, police, responders] = await Promise.all([loadPlaces(ctx),
      api.get('/providers?category=gov-police&limit=20'), api.get(`/providers?category=${KIND}&limit=20`)]);
    const numbers = new Map([...police.items, ...responders.items].filter((p) => p.kind === 'listing').map((p) => [p.id, p]));
    $('police').append(...[...numbers.values()].map((p) => providerCard(ui, places, p)));
    $('police-section').hidden = !numbers.size;
    const canAsk = responders.items.some((p) => p.kind !== 'listing');
    $('ask').hidden = !canAsk;
    $('ask-text').textContent = canAsk
      ? 'Checked responders who cover your area can accept and call you. This does not report it to the police, so call 112 first.'
      : 'No responder for this has joined SOSemergency yet, so a request here would reach nobody. Call 112 or go to the police.';
  } catch {
    $('ask-text').textContent = 'We could not load who can help right now. Do not wait for this page: call 112 or go to the police.';
  }
}
