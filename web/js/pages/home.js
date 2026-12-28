import { loadPlaces, providerCard } from '../places.js';

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  let places;
  try { places = await loadPlaces(ctx); } catch (err) { ctx.fail(err, notice); return; }

  places.fillCategories($('q-category'), 'Any service');
  places.linkCityArea($('q-city'), $('q-area'), { firstCity: 'Lagos or Abuja', firstArea: 'Any area' });

  let cursor = null;
  let query = null;
  let shown = 0;

  async function load(reset) {
    if (reset) { cursor = null; shown = 0; }
    const params = new URLSearchParams(query);
    if (cursor) params.set('cursor', cursor);
    ui.busy($('q-go'), true);
    try {
      const page = await api.get(`/providers?${params}`);
      if (reset) ui.clear($('results'));
      const ask = Object.fromEntries(['category', 'city', 'area'].filter((k) => query[k]).map((k) => [k, query[k]]));
      $('results').append(...page.items.map((p) => providerCard(ui, places, p, { ask })));
      cursor = page.nextCursor;
      shown += page.items.length;
      $('more').hidden = !cursor;
      $('count').textContent = shown
        ? `${shown}${cursor ? ' or more' : ''} found.`
        : 'Nobody matches yet. Try a wider area or untick a box. If anyone is in danger, call 112.';
      ui.hide(notice);
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('q-go'), false);
    }
  }

  const read = () => Object.fromEntries([
    ['category', $('q-category').value], ['city', $('q-city').value], ['area', $('q-area').value],
    ['openNow', $('q-open').checked], ['is24Hours', $('q-24').checked],
  ].filter(([, v]) => v));

  $('search-form').addEventListener('submit', (e) => { e.preventDefault(); query = read(); load(true); });
  $('more').addEventListener('click', () => load(false));
  query = {};
  await load(true);
}
