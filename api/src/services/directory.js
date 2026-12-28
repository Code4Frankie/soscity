import { notFound } from '../utils/errors.js';
import { isOpenAt, nigeriaNow } from '../utils/openHours.js';

/** What the public may see. Built field by field, so nothing private can slip out when a new field is added. */
export const toPublicProvider = (p, now) => ({
  id: p.id,
  kind: p.kind ?? 'provider',
  displayName: p.displayName,
  accountType: p.accountType ?? null,
  description: p.description ?? '',
  categories: p.categories ?? [],
  coverage: p.coverage ?? [],
  contactPhones: p.contactPhones ?? [],
  contactEmail: p.contactEmail ?? null,
  addressLine: p.addressLine ?? null,
  availability: p.availability ?? { is24Hours: false, emergencyCallouts: false, hours: [] },
  openNow: isOpenAt(p.availability, nigeriaNow(now)),
  isDemo: Boolean(p.isTestData),
});

export function createDirectoryService({ profileRepo, clock = () => new Date() }) {
  return {
    async search({ category, city, area, openNow, is24Hours, limit, cursor }) {
      const now = clock();
      const { items, nextCursor } = await profileRepo.search({
        category, city, area, limit, cursor, allDay: is24Hours, open: openNow ? nigeriaNow(now) : null,
      });
      return { items: items.map((p) => toPublicProvider(p, now)), nextCursor };
    },

    /** Anything not verified is the same 404 as an unknown id. */
    async get(id) {
      const profile = await profileRepo.findById(id);
      if (profile?.status !== 'verified') throw notFound();
      return toPublicProvider(profile, clock());
    },
  };
}
