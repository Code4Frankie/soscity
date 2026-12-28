import { AppError, notFound } from '../utils/errors.js';
import { newId } from '../utils/crypto.js';

const toView = (p) => ({
  id: p.id, displayName: p.displayName, description: p.description ?? '', categories: p.categories ?? [],
  coverage: p.coverage ?? [], contactPhones: p.contactPhones ?? [], contactEmail: p.contactEmail ?? null,
  addressLine: p.addressLine ?? null, availability: p.availability,
  visible: p.status === 'verified', updatedAt: p.updatedAt ?? null,
});

/** Government and public services: added by admins, no account and no sign-in. Shown in search next to verified providers. */
export function createListingService({ profileRepo, audit, markTestData = false, clock = () => new Date() }) {
  const fields = (input) => ({
    displayName: input.displayName, description: input.description, categories: input.categories, coverage: input.coverage,
    contactPhones: input.contactPhones, contactEmail: input.contactEmail ?? null, addressLine: input.addressLine ?? null,
    availability: input.availability,
  });
  const log = (admin, ctx, action, id) => audit({
    ctx, actorRole: 'admin', actorRef: admin.id, action, targetType: 'listing', targetRef: id,
  });
  const find = async (id) => {
    const listing = await profileRepo.findById(id);
    if (listing?.kind !== 'listing') throw notFound();
    return listing;
  };

  async function move(id, admin, ctx, from, to, action) {
    await find(id);
    const updated = await profileRepo.setStatusIf(id, [from], to);
    if (!updated) throw new AppError(409, 'INVALID_STATE', 'That has already been done. Please refresh the list.');
    await log(admin, ctx, action, id);
    return toView(updated);
  }

  return {
    async list({ limit, cursor }) {
      const { items, nextCursor } = await profileRepo.list({ kind: 'listing', limit, cursor });
      return { items: items.map(toView), nextCursor };
    },

    async create({ input, admin, ctx }) {
      const saved = await profileRepo.upsertForUser(`listing-${newId()}`, {
        ...fields(input), kind: 'listing', accountType: null, cacNumber: null, status: 'verified',
        verifiedAt: clock(), verifiedBy: admin.id, isTestData: markTestData,
      });
      await log(admin, ctx, 'admin.listing_created', saved.id);
      return toView(saved);
    },

    async update({ id, input, admin, ctx }) {
      const listing = await find(id);
      const saved = await profileRepo.upsertForUser(listing.userId, fields(input));
      await log(admin, ctx, 'admin.listing_updated', id);
      return toView(saved);
    },

    hide: ({ id, admin, ctx }) => move(id, admin, ctx, 'verified', 'suspended', 'admin.listing_hidden'),
    show: ({ id, admin, ctx }) => move(id, admin, ctx, 'suspended', 'verified', 'admin.listing_shown'),
  };
}
