import { label } from '../ui.js';

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  if (!ctx.require(['provider'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');

  let catalog; let areas; let profile = null;
  try {
    [catalog, areas] = await Promise.all([api.get('/categories'), api.get('/areas')]);
    try { profile = await api.get('/providers/me/profile', { auth: true }); } catch (err) { if (err.status !== 404) throw err; }
  } catch (err) {
    ctx.fail(err, notice);
    return;
  }

  // ---- build the checkbox groups from the public lists ----
  const check = (id, text, extra = {}) => ui.h('label', { class: 'check', for: id }, ui.h('input', { id, type: 'checkbox', ...extra }), text);

  const catBox = $('categories');
  ui.clear(catBox);
  catBox.append(ui.h('h2', { text: 'What you do' }), ui.h('p', { class: 'hint', text: 'Choose up to 5.' }));
  for (const group of catalog.categories.filter((c) => !c.parentSlug)) {
    const items = catalog.categories.filter((c) => c.parentSlug === group.slug);
    catBox.append(ui.h('fieldset', {}, ui.h('legend', { text: group.name }),
      ui.h('div', { class: 'grid' }, items.map((c) => check(`cat-${c.slug}`, c.name, { value: c.slug })))));
  }
  catBox.addEventListener('change', (e) => {
    if (doc.querySelectorAll('#categories input:checked').length > 5) {
      e.target.checked = false;
      ui.say(notice, 'error', 'You can choose up to 5 categories.');
    }
  });

  const covBox = $('coverage');
  ui.clear(covBox);
  covBox.append(ui.h('h2', { text: 'Where you work' }));
  for (const city of areas.cities) {
    const all = check(`cov-${city.slug}-all`, `Whole of ${city.name}`);
    const boxes = city.areas.map((a) => check(`area-${city.slug}-${a.slug}`, a.name, { value: a.slug, 'data-city': city.slug }));
    covBox.append(ui.h('fieldset', {}, ui.h('legend', { text: city.name }), all, ui.h('div', { class: 'grid' }, boxes)));
    all.querySelector('input').addEventListener('change', (e) => {
      for (const b of covBox.querySelectorAll(`input[data-city="${city.slug}"]`)) { b.disabled = e.target.checked; if (e.target.checked) b.checked = false; }
    });
  }

  const hoursBox = $('hours');
  ui.clear(hoursBox);
  for (let d = 1; d <= 7; d += 1) {
    const from = ui.h('input', { id: `hrs-${d}-from`, type: 'time', value: '08:00', 'aria-label': `${label.days[d]} opens`, disabled: true });
    const to = ui.h('input', { id: `hrs-${d}-to`, type: 'time', value: '18:00', 'aria-label': `${label.days[d]} closes`, disabled: true });
    const on = check(`hrs-${d}-on`, label.days[d]);
    on.querySelector('input').addEventListener('change', (e) => { from.disabled = !e.target.checked; to.disabled = !e.target.checked; });
    hoursBox.append(on, ui.h('div', { class: 'times' }, from, ui.h('span', { text: 'to' }), to));
  }
  $('is24Hours').addEventListener('change', (e) => { $('hours-block').hidden = e.target.checked; });

  // ---- fill from the saved profile ----
  function fill(p) {
    if (!p) return;
    $('displayName').value = p.displayName;
    $('description').value = p.description ?? '';
    for (const slug of p.categories) { const box = $(`cat-${slug}`); if (box) box.checked = true; }
    for (const c of p.coverage) {
      if (c.citywide) { const all = $(`cov-${c.city}-all`); all.checked = true; all.dispatchEvent(new doc.defaultView.Event('change')); }
      for (const slug of c.areas) { const box = $(`area-${c.city}-${slug}`); if (box) box.checked = true; }
    }
    $('is24Hours').checked = p.availability.is24Hours;
    $('hours-block').hidden = p.availability.is24Hours;
    $('emergencyCallouts').checked = p.availability.emergencyCallouts;
    for (const slot of p.availability.hours) {
      const on = $(`hrs-${slot.day}-on`);
      on.checked = true;
      $(`hrs-${slot.day}-from`).disabled = false; $(`hrs-${slot.day}-to`).disabled = false;
      $(`hrs-${slot.day}-from`).value = slot.open; $(`hrs-${slot.day}-to`).value = slot.close;
    }
    p.contactPhones.forEach((n, i) => { $(`phone-${i}`).value = n; });
    $('contactEmail').value = p.contactEmail ?? '';
    $('addressLine').value = p.addressLine ?? '';
    $('cacNumber').value = p.cacNumber ?? '';
  }

  function collect() {
    const body = {
      displayName: $('displayName').value.trim(),
      description: $('description').value.trim(),
      categories: [...doc.querySelectorAll('#categories input:checked')].map((i) => i.value),
      coverage: [],
      contactPhones: [0, 1, 2].map((i) => $(`phone-${i}`).value.trim()).filter(Boolean),
      availability: { is24Hours: $('is24Hours').checked, emergencyCallouts: $('emergencyCallouts').checked, hours: [] },
    };
    for (const city of areas.cities) {
      const all = $(`cov-${city.slug}-all`).checked;
      const picked = [...doc.querySelectorAll(`#coverage input[data-city="${city.slug}"]:checked`)].map((i) => i.value);
      if (all || picked.length) body.coverage.push({ city: city.slug, citywide: all, areas: all ? [] : picked });
    }
    if (!body.availability.is24Hours) {
      for (let d = 1; d <= 7; d += 1) {
        if ($(`hrs-${d}-on`).checked) body.availability.hours.push({ day: d, open: $(`hrs-${d}-from`).value, close: $(`hrs-${d}-to`).value });
      }
    }
    for (const field of ['contactEmail', 'addressLine', 'cacNumber']) {
      const v = $(field).value.trim();
      if (v) body[field] = v;
    }
    return body;
  }

  function showStatus(p) {
    const el = $('status');
    el.hidden = false;
    if (!p) {
      el.className = 'notice notice-info';
      el.textContent = 'Not saved yet. Fill in your details and save your profile.';
      return;
    }
    el.className = `notice ${p.status === 'suspended' ? 'notice-error' : p.status === 'verified' ? 'notice-ok' : 'notice-info'}`;
    el.textContent = `Status: ${label.status[p.status]}.${p.reviewMessage ? ` ${p.reviewMessage}` : ''}`;
  }

  async function save() {
    const body = collect();
    if (!body.displayName) { $('displayName').focus(); throw Object.assign(new Error('Enter your business or trading name.'), { status: 0, errorCode: 'LOCAL' }); }
    return api.put('/providers/me/profile', body, { auth: true });
  }

  fill(profile);
  showStatus(profile);

  $('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    ui.busy($('save'), true);
    try {
      profile = await save();
      showStatus(profile);
      ui.say(notice, 'ok', 'Profile saved.');
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('save'), false);
    }
  });

  $('review').addEventListener('click', async () => {
    ui.busy($('review'), true);
    try {
      await save();
      profile = await api.post('/providers/me/profile/submit', {}, { auth: true });
      showStatus(profile);
      ui.say(notice, 'ok', 'Sent for review. Our team will check your details and may call you.');
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('review'), false);
    }
  });
}
