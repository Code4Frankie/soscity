import { AppError, notFound } from '../utils/errors.js';
import { COMPLAINT_KEEP_MS, MAX_REPORTS_PER_ENTRY_DAY } from '../config/complaints.js';
import { COUNTER_KEEP_MS } from '../config/messages.js';

/** Anyone can report a provider or a listing. Staff read reports and record what they did; the provider never sees them. */
export function createComplaintService({
  complaintRepo, profileRepo, counterRepo, audit, notifications, markTestData = false, clock = () => new Date(),
}) {
  async function view(c) {
    const profile = await profileRepo.findById(c.profileId);
    return {
      id: c.id, reason: c.reason, details: c.details, phone: c.phone, status: c.status, outcome: c.outcome,
      createdAt: c.createdAt, resolvedAt: c.resolvedAt,
      about: { id: c.profileId, displayName: profile?.displayName ?? null, kind: profile?.kind ?? 'provider', status: profile?.status ?? null },
    };
  }

  return {
    async report({ id, input, ctx }) {
      const profile = await profileRepo.findById(id);
      // Someone may still need to report a provider after a suspension. Drafts were never public.
      if (!['verified', 'suspended'].includes(profile?.status)) throw notFound();
      const now = clock();
      const key = `report:${id}:${now.toISOString().slice(0, 10)}`;
      if (!(await counterRepo.take(key, MAX_REPORTS_PER_ENTRY_DAY, new Date(now.getTime() + COUNTER_KEEP_MS)))) {
        throw new AppError(429, 'TOO_MANY_REPORTS', 'We already have many reports about this today and are looking into it.');
      }
      const saved = await complaintRepo.create({
        ...input, profileId: id, createdAt: now, purgeAt: new Date(now.getTime() + COMPLAINT_KEEP_MS), isTestData: markTestData,
      });
      await audit({ ctx, actorRole: 'anonymous', action: 'complaint.received', targetType: 'complaint', targetRef: saved.id, meta: { reason: saved.reason } });
      notifications.complaintReceived();
      return { status: 'received' };
    },

    async list({ filters, admin, ctx }) {
      const { items, nextCursor } = await complaintRepo.list(filters);
      await audit({ ctx, actorRole: 'admin', actorRef: admin.id, action: 'admin.complaints_viewed', meta: { shown: items.length } });
      return { items: await Promise.all(items.map(view)), nextCursor };
    },

    async resolve({ id, outcome, admin, ctx }) {
      const updated = await complaintRepo.resolve(id, { outcome, resolvedAt: clock() });
      if (!updated) throw new AppError(409, 'INVALID_STATE', 'This complaint is already closed, or was deleted. Please refresh.');
      await audit({ ctx, actorRole: 'admin', actorRef: admin.id, action: 'admin.complaint_resolved', targetType: 'complaint', targetRef: id, meta: { reason: outcome } });
      return view(updated);
    },
  };
}
