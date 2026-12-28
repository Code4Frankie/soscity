import { AppError, notFound } from '../utils/errors.js';
import { toOwnView } from './providerProfile.js';

// What an admin may do, and from which states. Moves are checked in the database, so two admins cannot clash.
const RULES = {
  approve: { from: ['pending_review'], to: 'verified', action: 'admin.provider_approved' },
  reject: { from: ['pending_review'], to: 'draft', action: 'admin.provider_rejected' },
  suspend: { from: ['draft', 'pending_review', 'verified'], to: 'suspended', action: 'admin.provider_suspended' },
  reinstate: { from: ['suspended'], to: 'pending_review', action: 'admin.provider_reinstated' },
};

const summary = (p) => ({
  id: p.id,
  displayName: p.displayName,
  accountType: p.accountType ?? null,
  status: p.status,
  categories: p.categories ?? [],
  cities: (p.coverage ?? []).map((c) => c.city),
  submittedAt: p.submittedAt ?? null,
  updatedAt: p.updatedAt ?? null,
});

export function createAdminProviderService({ profileRepo, userRepo, audit, notifications, clock = () => new Date() }) {
  async function transition(kind, { id, admin, ctx, reason, method }) {
    const rule = RULES[kind];
    const profile = await profileRepo.findById(id);
    if (!profile || profile.kind === 'listing') throw notFound(); // listings have their own screens

    const patch = { reviewReason: reason ?? null };
    if (kind === 'approve') Object.assign(patch, { verifiedAt: clock(), verifiedBy: admin.id, verificationMethod: method });
    if (kind === 'reject') patch.submittedAt = null;
    if (kind === 'reinstate') patch.submittedAt = clock();

    const updated = await profileRepo.setStatusIf(id, rule.from, rule.to, patch);
    if (!updated) {
      throw new AppError(409, 'INVALID_STATE', 'This profile is not in a state where that can be done. Please refresh and check its status.');
    }
    const meta = { from: profile.status, to: rule.to };
    if (reason) meta.reason = reason;
    if (method) meta.method = method;
    await audit({
      ctx, actorRole: 'admin', actorRef: admin.id, action: rule.action,
      targetType: 'provider_profile', targetRef: id, meta,
    });
    notifications.profileReviewed(kind, updated);
    return toOwnView(updated);
  }

  return {
    async list({ status, limit, cursor }) {
      const { items, nextCursor } = await profileRepo.list({ status, limit, cursor });
      return { items: items.map(summary), nextCursor };
    },

    /** The detail view shows the provider's private login phone so staff can call to verify. Every view is audited. */
    async get({ id, admin, ctx }) {
      const profile = await profileRepo.findById(id);
      if (!profile || profile.kind === 'listing') throw notFound(); // listings have their own screens
      const owner = await userRepo.findById(profile.userId);
      await audit({
        ctx, actorRole: 'admin', actorRef: admin.id, action: 'admin.provider_viewed',
        targetType: 'provider_profile', targetRef: id,
      });
      return {
        ...toOwnView(profile),
        loginPhone: owner?.phone ?? null,
        loginEmail: owner?.email ?? null,
        verificationMethod: profile.verificationMethod ?? null,
      };
    },

    approve: (args) => transition('approve', args),
    reject: (args) => transition('reject', args),
    suspend: (args) => transition('suspend', args),
    reinstate: (args) => transition('reinstate', args),
  };
}

export function createAuditViewService({ auditModel }) {
  return {
    /** Entries hold opaque ids, counts and codes only. The hashed IP is not shown. */
    async list(filters) {
      const { items, nextCursor } = await auditModel.list(filters);
      return {
        entries: items.map((e) => ({
          id: e.id, at: e.at, actorRole: e.actorRole, actorRef: e.actorRef ?? null, action: e.action,
          targetType: e.targetType ?? null, targetRef: e.targetRef ?? null, requestId: e.requestId ?? null,
          meta: e.meta ?? null, isTestData: Boolean(e.isTestData),
        })),
        nextCursor,
      };
    },
  };
}
