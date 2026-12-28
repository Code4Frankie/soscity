import { label } from './ui.js';

/** The service and place lists from the API, with names and form helpers shared by several pages. */
export async function loadPlaces(ctx) {
  const { api, ui } = ctx;
  const [{ categories }, { cities }] = await Promise.all([api.get('/categories'), api.get('/areas')]);
  const categoryName = Object.fromEntries(categories.map((c) => [c.slug, c.name]));
  const cityBySlug = Object.fromEntries(cities.map((c) => [c.slug, c]));
  const cityName = (slug) => cityBySlug[slug]?.name ?? slug;
  const areaName = (city, slug) => cityBySlug[city]?.areas.find((a) => a.slug === slug)?.name ?? slug;

  return {
    categories, cities, cityName, areaName,
    category: (slug) => categoryName[slug] ?? slug,
    place: (r) => `${areaName(r.city, r.area)}, ${cityName(r.city)}`,
    coverage: (list) => list.map((c) => (c.citywide ? `All of ${cityName(c.city)}`
      : `${cityName(c.city)}: ${c.areas.map((a) => areaName(c.city, a)).join(', ')}`)).join('. '),
    hours: (a) => (a.is24Hours ? '24 hours, every day'
      : a.hours.map((h) => `${label.days[h.day]} ${h.open} to ${h.close}`).join('. ') || 'Not given')
      + (a.emergencyCallouts ? '. Takes emergency call-outs outside these hours.' : ''),

    fillCategories(select, first) {
      select.append(ui.h('option', { value: '', text: first }));
      for (const g of categories.filter((c) => !c.parentSlug)) {
        select.append(ui.h('optgroup', { label: g.name },
          categories.filter((c) => c.parentSlug === g.slug).map((c) => ui.h('option', { value: c.slug, text: c.name }))));
      }
    },

    /** Two linked lists: choosing a city fills in its areas. Returns set(city, area) for filling them from a link. */
    linkCityArea(citySelect, areaSelect, { firstCity, firstArea }) {
      citySelect.append(ui.h('option', { value: '', text: firstCity }), ...cities.map((c) => ui.h('option', { value: c.slug, text: c.name })));
      const fillAreas = () => {
        ui.clear(areaSelect);
        areaSelect.append(ui.h('option', { value: '', text: citySelect.value ? firstArea : 'Choose a city first' }),
          ...(cityBySlug[citySelect.value]?.areas ?? []).map((a) => ui.h('option', { value: a.slug, text: a.name })));
        areaSelect.disabled = !citySelect.value;
      };
      citySelect.addEventListener('change', fillAreas);
      fillAreas();
      return (city, area) => { citySelect.value = city ?? ''; fillAreas(); if (area) areaSelect.value = area; };
    },
  };
}

/** Big call buttons. The number is always written out, so it can be read aloud or dialled on another phone. */
export const callButtons = (ui, name, phones) => phones.map((n) => ui.h('a', {
  class: 'btn btn-call', href: `tel:${n}`, 'aria-label': `Call ${name} on ${n}`, text: `Call ${n.replace(/^\+234/, '0')}`,
}));

/** One search result. `ask` adds a link to send this provider a request (listings cannot receive them). */
export function providerCard(ui, places, p, { ask = null } = {}) {
  const query = new URLSearchParams({ provider: p.id, ...(ask ?? {}) });
  return ui.h('li', { class: 'card' },
    ui.h('div', { class: 'card-head' },
      ui.h('h3', {}, ui.h('a', { href: `service.html?id=${p.id}`, text: p.displayName })),
      ui.h('span', { class: `badge ${p.openNow ? 'badge-verified' : ''}`, text: p.openNow ? 'Open now' : 'Closed now' }),
      p.kind === 'listing' && ui.h('span', { class: 'badge', text: 'Public service' }),
      p.isDemo && ui.h('span', { class: 'badge badge-suspended', text: 'Demo, not real' })),
    ui.h('p', { text: p.categories.map(places.category).join(', ') }),
    ui.h('p', { class: 'hint', text: places.coverage(p.coverage) }),
    ui.h('div', { class: 'actions' }, callButtons(ui, p.displayName, p.contactPhones.slice(0, 1)),
      ask && p.kind !== 'listing' && ui.h('a', { class: 'btn btn-quiet', href: `request.html?${query}`, 'aria-label': `Send a request to ${p.displayName}`, text: 'Send a request' })));
}

export const ago = (iso, now = Date.now()) => {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString();
};
