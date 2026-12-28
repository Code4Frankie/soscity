import { categories, cities } from '../config/taxonomy.js';

/** Public lists the web app needs to draw its forms and filters. Safe to cache. */
export function registerReferenceRoutes(route) {
  const cache = (res) => res.set('Cache-Control', 'public, max-age=3600');
  route('get', '/categories', 'public', (req, res) => { cache(res); res.json({ categories }); });
  route('get', '/areas', 'public', (req, res) => { cache(res); res.json({ cities }); });
}
