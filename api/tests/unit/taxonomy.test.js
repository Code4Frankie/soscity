import {
  categories, categoryGroups, leafCategorySlugs, cities, areaSlugsByCity,
} from '../../src/config/taxonomy.js';
import { profileSchema } from '../../src/validators/providerProfile.js';
import { demoProviders } from '../../scripts/seed-data.js';

describe('taxonomy', () => {
  test('category slugs are unique, parents exist, names are short', () => {
    const slugs = categories.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const c of categories) {
      expect(c.name.length).toBeLessThanOrEqual(80);
      if (c.parentSlug) expect(slugs).toContain(c.parentSlug);
    }
  });

  test('groups are not selectable; their items are', () => {
    for (const g of categoryGroups) {
      expect(leafCategorySlugs.has(g.slug)).toBe(false);
      for (const [slug] of g.items) expect(leafCategorySlugs.has(slug)).toBe(true);
    }
  });

  test('launch cities are Lagos and Abuja, with unique area slugs inside each', () => {
    expect(cities.map((c) => c.slug)).toEqual(['lagos', 'abuja']);
    for (const c of cities) {
      const slugs = c.areas.map((a) => a.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
      expect(areaSlugsByCity.get(c.slug).size).toBe(slugs.length);
    }
  });

  test('demo seed providers pass the same validation as real input', () => {
    for (const d of demoProviders) {
      const { error } = profileSchema.validate(d.profile);
      expect([d.profile.displayName, error?.message]).toEqual([d.profile.displayName, undefined]);
    }
  });
});
