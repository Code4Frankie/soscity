import { loadPlaces } from '../places.js';
import { readPosition } from '../geo.js';

export async function init(ctx) {
  const { doc, ui, api, win, session, go } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  const link = new URLSearchParams(win.location.search);
  let places;
  let provider = null;
  let position = null;

  try {
    places = await loadPlaces(ctx);
  } catch (err) { ctx.fail(err, notice); return; }
  places.fillCategories($('category'), 'Choose one');
  const setPlace = places.linkCityArea($('city'), $('area'), { firstCity: 'Choose one', firstArea: 'Choose one' });
  if (link.get('category')) $('category').value = link.get('category');
  if (link.get('city')) setPlace(link.get('city'), link.get('area'));

  if (/^[a-f0-9]{24}$/.test(link.get('provider') ?? '')) {
    try {
      provider = await api.get(`/providers/${link.get('provider')}`);
      $('intro').textContent = `This goes to ${provider.displayName} only. If they do not answer, you can offer it to everyone nearby.`;
      if (!$('category').value) [$('category').value] = provider.categories;
      if (!$('city').value) setPlace(provider.coverage[0].city, provider.coverage[0].areas.length === 1 ? provider.coverage[0].areas[0] : '');
    } catch { ui.say(notice, 'info', 'That provider is not available any more. Your request will go to everyone who covers your area.'); }
  }

  const warn = () => { $('serious').hidden = $('category').value !== 'kidnapped-missing'; };
  $('category').addEventListener('change', warn);
  warn();

  const geo = win.navigator?.geolocation;
  $('locate-box').hidden = !geo;
  $('locate').addEventListener('click', async () => {
    $('located').textContent = 'Finding you...';
    try {
      const { point, accuracy } = await readPosition(geo);
      position = point;
      $('located').textContent = `Location added, accurate to about ${accuracy} metres.`;
    } catch {
      position = null;
      $('located').textContent = 'We could not get your location. Type a landmark above instead.';
    }
  });

  $('request-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    for (const [id, message] of [['category', 'Choose what you need.'], ['city', 'Choose your city.'], ['area', 'Choose your area.'], ['phone', 'Enter your mobile number.']]) {
      if (!$(id).value.trim()) { ui.say(notice, 'error', message); $(id).focus(); return; }
    }
    const body = { category: $('category').value, city: $('city').value, area: $('area').value, phone: $('phone').value.trim(), details: $('details').value.trim() };
    for (const id of ['name', 'landmark']) if ($(id).value.trim()) body[id] = $(id).value.trim();
    if (position) body.position = position;
    if (provider) body.providerId = provider.id;
    ui.busy($('send'), true);
    try {
      const sent = await api.post('/requests', body, { auth: Boolean(session.get()) });
      go(`track.html#${sent.token}`); // after the # it stays in the browser and is never sent to a server
    } catch (err) {
      if (provider && err.errorCode === 'NO_PROVIDER') {
        ui.say(notice, 'error', `${provider.displayName} does not cover that service in that area. Send again to offer it to everyone who does.`);
        provider = null;
        $('intro').textContent = 'This will go to every checked provider who covers your area.';
      } else ctx.fail(err, notice);
    } finally {
      ui.busy($('send'), false);
    }
  });
}
