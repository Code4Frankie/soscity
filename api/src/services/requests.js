import { AppError, notFound } from '../utils/errors.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { isOpenAt, nigeriaNow } from '../utils/openHours.js';
import { MAX_OPEN_PER_PHONE, REQUEST_KEEP_MS, REQUEST_OPEN_MS } from '../config/requests.js';

const covers = (profile, { category, city, area }) => profile.categories.includes(category)
  && profile.coverage.some((c) => c.city === city && (c.citywide || c.areas.includes(area)));

const noProvider = () => new AppError(409, 'NO_PROVIDER',
  'No checked provider covers that service in that area yet. If anyone is in danger, call 112 now.');
const taken = () => new AppError(409, 'REQUEST_TAKEN',
  'This request is no longer open. Someone else may have accepted it, or the customer cancelled it.');
const closed = () => new AppError(409, 'INVALID_STATE', 'This request has already been closed or changed. Please refresh.');

export function createRequestService({ requestRepo, profileRepo, audit, notifications, markTestData = false, clock = () => new Date() }) {
  const openSince = () => new Date(clock().getTime() - REQUEST_OPEN_MS);
  const statusOf = (r) => (r.status === 'open' && r.createdAt <= openSince() ? 'expired' : r.status);
  const log = (ctx, actorRole, actorRef, action, id, meta) => audit({
    ctx, actorRole, actorRef, action, targetType: 'request', targetRef: id, meta,
  });

  /** Providers who can be sent requests. Government listings have no account, so they can only be phoned. */
  async function matching({ category, city, area }) {
    const found = [];
    let cursor = null;
    do {
      const page = await profileRepo.search({ category, city, area, limit: 50, cursor });
      found.push(...page.items.filter((p) => p.kind !== 'listing'));
      cursor = page.nextCursor;
    } while (cursor);
    return found;
  }

  async function customerView(r) {
    const profile = r.profileId ? await profileRepo.findById(r.profileId) : null;
    const usable = profile && profile.status !== 'suspended';
    return {
      status: statusOf(r), category: r.category, city: r.city, area: r.area, createdAt: r.createdAt,
      acceptedAt: r.acceptedAt ?? null, sentToOne: Boolean(r.targetProfileId), alerted: r.alerted ?? 0,
      provider: usable ? { id: profile.id, displayName: profile.displayName, contactPhones: profile.contactPhones } : null,
      providerUnavailable: Boolean(profile && !usable),
    };
  }

  /** Before accepting, a provider sees the job but not who or exactly where. */
  const jobView = (r) => ({
    id: r.id, status: statusOf(r), category: r.category, city: r.city, area: r.area, details: r.details,
    createdAt: r.createdAt, chosenForYou: Boolean(r.targetProfileId),
  });
  /** Once a job is closed the customer's details are hidden again. */
  const heldView = (r) => ({
    ...jobView(r), acceptedAt: r.acceptedAt,
    customer: r.status === 'accepted'
      ? { name: r.name, phone: r.phone, landmark: r.landmark, position: r.position ?? null } : null,
  });

  async function byToken(token) {
    const r = await requestRepo.findByTokenHash(sha256(token));
    if (!r) throw notFound();
    return r;
  }
  async function ownProfile(user) {
    const profile = await profileRepo.findByUserId(user.id);
    return profile && profile.status !== 'suspended' ? profile : null;
  }

  async function providerMove(kind, { id, user, ctx }) {
    const profile = await ownProfile(user);
    const current = profile && await requestRepo.findById(id);
    if (!current || current.profileId !== profile.id) throw notFound();
    const updated = await requestRepo.move(id, kind === 'complete'
      ? { from: ['accepted'], profileId: profile.id, set: { status: 'completed', closedAt: clock() } }
      // Back to every matching provider, with a fresh two hours, but not to this one again.
      : { from: ['accepted'], profileId: profile.id, releasedBy: profile.id,
        set: { status: 'open', profileId: null, targetProfileId: null, acceptedAt: null, alerted: 0, createdAt: clock() } });
    if (!updated) throw closed();
    await log(ctx, 'provider', user.id, kind === 'complete' ? 'request.completed' : 'request.released', id);
    if (kind === 'release') {
      notifications.requestReleased(updated, profile);
      const others = (await matching(updated)).filter((p) => !updated.releasedBy.includes(p.id));
      if (others.length) notifications.requestOpened(updated, others);
    }
    return kind === 'complete' ? heldView(updated) : { id, status: 'released' };
  }

  return {
    async create({ input, user, ctx }) {
      const { providerId = null, ...details } = input;
      let providers;
      if (providerId) {
        const chosen = await profileRepo.findById(providerId);
        providers = chosen?.status === 'verified' && chosen.kind !== 'listing' && covers(chosen, input) ? [chosen] : [];
      } else {
        providers = await matching(input);
      }
      // Say so at once rather than leave someone waiting for a reply that cannot come. Nothing is stored.
      if (!providers.length) throw noProvider();

      if (await requestRepo.countOpenByPhone(input.phone, openSince()) >= MAX_OPEN_PER_PHONE) {
        throw new AppError(429, 'TOO_MANY_OPEN',
          'There are already several open requests for this number. Call a provider directly, or 112 if anyone is in danger.');
      }

      const now = clock();
      const token = randomToken();
      const customer = user?.role === 'customer' ? user : null;
      const saved = await requestRepo.create({
        ...details, tokenHash: sha256(token), status: 'open', customerId: customer?.id ?? null, targetProfileId: providerId,
        createdAt: now, purgeAt: new Date(now.getTime() + REQUEST_KEEP_MS), isTestData: markTestData,
      });
      const at = nigeriaNow(now);
      const openNow = providers.filter((p) => isOpenAt(p.availability, at)).length;
      await log(ctx, customer ? 'customer' : 'anonymous', customer?.id, 'request.created', saved.id,
        { matched: providers.length, openNow, chosen: Boolean(providerId) });
      notifications.requestOpened(saved, providers);
      return { token, matched: providers.length, openNow, request: await customerView(saved) };
    },

    async track(token) { return customerView(await byToken(token)); },

    async cancel({ token, ctx }) {
      const r = await byToken(token);
      const updated = await requestRepo.move(r.id, { from: ['open', 'accepted'], set: { status: 'cancelled', closedAt: clock() } });
      if (!updated) throw closed();
      await log(ctx, r.customerId ? 'customer' : 'anonymous', r.customerId ?? undefined, 'request.cancelled', r.id, { from: r.status });
      return customerView(updated);
    },

    /** The chosen provider is not answering: offer it to everyone who covers the area. */
    async widen({ token, ctx }) {
      const r = await byToken(token);
      if (statusOf(r) !== 'open') throw closed();
      const updated = await requestRepo.move(r.id, { from: ['open'], set: { targetProfileId: null } });
      if (!updated) throw closed();
      await log(ctx, r.customerId ? 'customer' : 'anonymous', r.customerId ?? undefined, 'request.widened', r.id);
      const others = (await matching(updated)).filter((p) => p.id !== r.targetProfileId && !updated.releasedBy.includes(p.id));
      if (others.length) notifications.requestOpened(updated, others);
      return customerView(updated);
    },

    async listForCustomer(user) {
      const rows = await requestRepo.listByCustomer(user.id);
      return { items: await Promise.all(rows.map(async (r) => ({ id: r.id, ...await customerView(r) }))) };
    },

    async inbox(user) {
      const profile = await ownProfile(user);
      if (!profile) return { receiving: false, open: [], accepted: [], closed: [] };
      const receiving = profile.status === 'verified';
      const [open, held] = await Promise.all([
        receiving ? requestRepo.listOpenFor({
          profileId: profile.id, categories: profile.categories, coverage: profile.coverage, since: openSince(),
        }) : [],
        requestRepo.listByProvider(profile.id),
      ]);
      return {
        receiving, open: open.map(jobView),
        accepted: held.filter((r) => r.status === 'accepted').map(heldView),
        closed: held.filter((r) => r.status !== 'accepted').map(heldView),
      };
    },

    async accept({ id, user, ctx }) {
      const profile = await ownProfile(user);
      const current = await requestRepo.findById(id);
      const theirs = profile?.status === 'verified' && current && covers(profile, current)
        && [null, profile.id].includes(current.targetProfileId);
      if (!theirs) throw notFound();
      const updated = await requestRepo.accept(id, { profileId: profile.id, since: openSince(), now: clock() });
      if (!updated) throw taken();
      await log(ctx, 'provider', user.id, 'request.accepted', id);
      notifications.requestAccepted(updated, profile);
      return heldView(updated);
    },

    complete: (args) => providerMove('complete', args),
    release: (args) => providerMove('release', args),
  };
}
