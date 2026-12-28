import Joi from 'joi';

export const VERIFICATION_METHODS = ['cac_checked', 'phone_call', 'site_visit', 'referral', 'other'];
export const REJECT_REASONS = ['incomplete', 'cannot_verify', 'not_an_emergency_service', 'duplicate', 'other'];
export const SUSPEND_REASONS = ['complaint', 'fraud_suspected', 'requested_by_provider', 'policy_breach', 'other'];
const CURSOR = /^\d{10,15}\.[a-f0-9]{24}$/;

export const approveSchema = Joi.object({ method: Joi.string().valid(...VERIFICATION_METHODS).required() });
export const rejectSchema = Joi.object({ reason: Joi.string().valid(...REJECT_REASONS).required() });
export const suspendSchema = Joi.object({ reason: Joi.string().valid(...SUSPEND_REASONS).required() });

export const providerListQuery = Joi.object({
  status: Joi.string().valid('pending_review', 'verified', 'draft', 'suspended', 'all').default('pending_review'),
  limit: Joi.number().integer().min(1).max(50).default(20),
  cursor: Joi.string().pattern(CURSOR),
});

export const auditQuery = Joi.object({
  action: Joi.string().pattern(/^[a-z]+(\.[a-z_]+)+$/).max(60),
  actorRole: Joi.string().valid('anonymous', 'customer', 'provider', 'admin', 'system'),
  from: Joi.date().iso(),
  to: Joi.date().iso(),
  limit: Joi.number().integer().min(1).max(100).default(50),
  cursor: Joi.string().pattern(CURSOR),
});
