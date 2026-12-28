import { loadPlaces } from '../places.js';

const OFFICE_HOURS = [1, 2, 3, 4, 5].map((day) => ({ day, open: '08:00', close: '16:00' }));

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  if (!ctx.require(['admin'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  let places;
  try { places = await loadPlaces(ctx); } catch (err) { ctx.fail(err, notice); return; }
  places.fillCategories($('category'), 'Choose one');
  const setPlace = places.linkCityArea($('city'), $('area'), { firstCity: 'Choose one', firstArea: 'Whole city' });

  let editing = null;
  let cursor = null;

  function openForm(item) {
    editing = item;
    ui.hide(notice);
    $('listing-form').reset();
    $('form-title').textContent = item ? `Edit ${item.displayName}` : 'Add a listing';
    $('save').textContent = item ? 'Save changes' : 'Save and show in search';
    $('displayName').value = item?.displayName ?? '';
    $('category').value = item?.categories[0] ?? '';
    setPlace(item?.coverage[0].city, item?.coverage[0].areas[0]);
    [0, 1, 2].forEach((i) => { $(`phone-${i}`).value = item?.contactPhones[i] ?? ''; });
    $('addressLine').value = item?.addressLine ?? '';
    $('description').value = item?.description ?? '';
    $('hours-keep-row').hidden = !item;
    $(item ? 'hours-keep' : 'hours-all').checked = true;
    $('list-view').hidden = true;
    $('listing-form').hidden = false;
    $('form-title').focus();
  }
  function closeForm() { $('listing-form').hidden = true; $('list-view').hidden = false; }

  async function move(item, action) {
    try {
      await api.post(`/admin/listings/${item.id}/${action}`, {}, { auth: true });
      await load(true);
      ui.say(notice, 'ok', action === 'hide' ? 'Hidden from the public.' : 'Showing in search again.');
    } catch (err) { ctx.fail(err, notice); }
  }

  async function load(reset) {
    if (reset) { cursor = null; ui.clear($('listings')); }
    try {
      const page = await api.get(`/admin/listings${cursor ? `?cursor=${cursor}` : ''}`, { auth: true });
      $('listings').append(...page.items.map((p) => ui.h('li', { class: 'row' },
        ui.h('div', {}, ui.h('strong', { text: p.displayName }),
          ui.h('span', { class: 'hint', text: `${p.categories.map(places.category).join(', ')}. ${places.coverage(p.coverage)}. ${p.contactPhones.join(', ')}` })),
        ui.h('span', { class: `badge ${p.visible ? 'badge-verified' : ''}`, text: p.visible ? 'Showing' : 'Hidden' }),
        ui.h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Edit ${p.displayName}`, text: 'Edit', onclick: () => openForm(p) }),
        ui.h('button', { class: 'btn btn-small btn-quiet', type: 'button', 'aria-label': `${p.visible ? 'Hide' : 'Show'} ${p.displayName}`,
          text: p.visible ? 'Hide' : 'Show', onclick: () => move(p, p.visible ? 'hide' : 'show') }))));
      cursor = page.nextCursor;
      $('more').hidden = !cursor;
      $('empty').hidden = $('listings').children.length > 0;
    } catch (err) { ctx.fail(err, notice); }
  }

  $('add').addEventListener('click', () => openForm(null));
  $('cancel').addEventListener('click', closeForm);
  $('more').addEventListener('click', () => load(false));
  $('listing-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const phones = [0, 1, 2].map((i) => $(`phone-${i}`).value.trim()).filter(Boolean);
    for (const [ok, id, message] of [[$('displayName').value.trim(), 'displayName', 'Enter a name.'], [$('category').value, 'category', 'Choose a service.'],
      [$('city').value, 'city', 'Choose a city.'], [phones.length, 'phone-0', 'Enter at least one number.']]) {
      if (!ok) { ui.say(notice, 'error', message); $(id).focus(); return; }
    }
    const area = $('area').value;
    const place = { city: $('city').value, citywide: !area, areas: area ? [area] : [] };
    // The form shows one service and one place. Anything else already saved is kept, unless that part was changed.
    const samePlace = editing && editing.coverage[0].city === place.city && (editing.coverage[0].areas[0] ?? '') === area;
    const body = {
      displayName: $('displayName').value.trim(), description: $('description').value.trim(),
      categories: editing?.categories[0] === $('category').value ? editing.categories : [$('category').value],
      coverage: samePlace ? editing.coverage : [place], contactPhones: phones,
      availability: $('hours-keep').checked ? editing.availability
        : { is24Hours: $('hours-all').checked, emergencyCallouts: false, hours: $('hours-all').checked ? [] : OFFICE_HOURS },
    };
    if ($('addressLine').value.trim()) body.addressLine = $('addressLine').value.trim();
    if (editing?.contactEmail) body.contactEmail = editing.contactEmail;
    ui.busy($('save'), true);
    try {
      if (editing) await api.put(`/admin/listings/${editing.id}`, body, { auth: true });
      else await api.post('/admin/listings', body, { auth: true });
      closeForm();
      await load(true);
      ui.say(notice, 'ok', 'Listing saved.');
    } catch (err) { ctx.fail(err, notice); } finally { ui.busy($('save'), false); }
  });
  await load(true);
}
