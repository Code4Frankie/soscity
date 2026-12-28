import { AppError } from '../utils/errors.js';
import { sensitiveCategories } from '../config/taxonomy.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'We could not find what you asked for.');

export const REASON_MESSAGES = {
  incomplete: 'Your profile needs more detail. Please check it and send it for review again.',
  cannot_verify: 'We could not verify your business. Please check your contact numbers and CAC number, then send it for review again.',
  not_an_emergency_service: 'This service does not fit the SOSemergency emergency categories.',
  duplicate: 'We already have a profile for this business.',
  complaint: 'This profile is suspended after a complaint. Please contact SOSemergency support.',
  fraud_suspected: 'This profile is suspended while we check some details. Please contact SOSemergency support.',
  requested_by_provider: 'This profile is suspended at your request.',
  policy_breach: 'This profile is suspended because it broke SOSemergency rules. Please contact support.',
  other: 'Please contact SOSemergency support about this profile.',
};

export const toOwnView = (p) => ({
  id: p.id,
  displayName: p.displayName,
  accountType: p.accountType ?? null,
  description: p.description ?? '',
  categories: p.categories ?? [],
  coverage: p.coverage ?? [],
  contactPhones: p.contactPhones ?? [],
  contactEmail: p.contactEmail ?? null,
  addressLine: p.addressLine ?? null,
  cacNumber: p.cacNumber ?? null,
  availability: p.availability ?? { is24Hours: false, emergencyCallouts: false, hours: [] },
  status: p.status,
  reviewReason: p.reviewReason ?? null,
  reviewMessage: p.reviewReason ? (REASON_MESSAGES[p.reviewReason] ?? REASON_MESSAGES.other) : null,
  verifiedAt: p.verifiedAt ?? null,
  submittedAt: p.submittedAt ?? null,
  updatedAt: p.updatedAt ?? null,
});

/** What must be filled in before a profile can go for review. Names fields only. */
export function missingForReview(p) {
  const missing = [];
  if (!p.categories?.length) missing.push('categories');
  if (!p.coverage?.length) missing.push('coverage');
  if (!p.contactPhones?.length) missing.push('contactPhones');
  const a = p.availability;
  if (!a || (!a.is24Hours && !a.hours?.length)) missing.push('availability');
  if (p.accountType === 'corporate' && !p.cacNumber) missing.push('cacNumber');
  return missing;
}

export function createProviderProfileService({ profileRepo, userRepo, audit, notifications, markTestData = false, clock = () => new Date() }) {
  const suspended = () => new AppError(403, 'PROFILE_SUSPENDED', 'This profile is suspended. Please contact support.');

  return {
    async getOwn(userId) {
      const profile = await profileRepo.findByUserId(userId);
      if (!profile) throw notFound();
      return toOwnView(profile);
    },

    /** Providers can only ever reach their own profile: the id comes from the token, never from the request. */
    async saveOwn({ user, input, ctx }) {
      const account = await userRepo.findById(user.id);
      const existing = await profileRepo.findByUserId(user.id);
      if (existing?.status === 'suspended') throw suspended();

      let status = existing?.status ?? 'draft';
      const newlySensitive = input.categories.some((c) => sensitiveCategories.has(c) && !existing?.categories.includes(c));
      // Changing who the business is, or offering help with a kidnapping, sends a verified profile back for review.
      if (status === 'verified'
        && (existing.displayName !== input.displayName || (existing.cacNumber ?? null) !== (input.cacNumber ?? null) || newlySensitive)) {
        status = 'pending_review';
      }

      const saved = await profileRepo.upsertForUser(user.id, {
        displayName: input.displayName,
        accountType: account?.accountType ?? null,
        description: input.description,
        categories: input.categories,
        coverage: input.coverage,
        contactPhones: input.contactPhones,
        contactEmail: input.contactEmail ?? null,
        addressLine: input.addressLine ?? null,
        cacNumber: input.cacNumber ?? null,
        availability: input.availability,
        status,
        isTestData: existing?.isTestData ?? markTestData,
      });
      await audit({
        ctx, actorRole: 'provider', actorRef: user.id, action: 'provider.profile_saved',
        targetType: 'provider_profile', targetRef: saved.id,
        meta: { categories: input.categories.length, areas: input.coverage.length, backToReview: status !== (existing?.status ?? 'draft') },
      });
      if (existing?.status === 'verified' && status === 'pending_review') notifications.profileSubmitted();
      return toOwnView(saved);
    },

    async submit({ user, ctx }) {
      const profile = await profileRepo.findByUserId(user.id);
      if (!profile) throw notFound();
      if (profile.status === 'suspended') throw suspended();
      if (profile.status === 'pending_review' || profile.status === 'verified') return toOwnView(profile);

      const missing = missingForReview(profile);
      if (missing.length) {
        throw new AppError(400, 'PROFILE_INCOMPLETE', `Please complete these before submitting: ${missing.join(', ')}.`);
      }
      const updated = await profileRepo.setStatus(profile.id, 'pending_review', { submittedAt: clock(), reviewReason: null });
      await audit({
        ctx, actorRole: 'provider', actorRef: user.id, action: 'provider.profile_submitted',
        targetType: 'provider_profile', targetRef: profile.id,
      });
      notifications.profileSubmitted();
      return toOwnView(updated);
    },
  };
}
