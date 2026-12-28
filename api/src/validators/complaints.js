import Joi from 'joi';
import { COMPLAINT_OUTCOMES, COMPLAINT_REASONS } from '../config/complaints.js';
import { normalisePhone } from '../utils/phone.js';

export const reportSchema = Joi.object({
  reason: Joi.string().valid(...COMPLAINT_REASONS).required(),
  details: Joi.string().trim().max(500).pattern(/^[^<>]*$/).allow('').default(''),
  phone: Joi.string().max(20).custom((v, h) => normalisePhone(v) ?? h.error('any.invalid')),
});
export const resolveSchema = Joi.object({ outcome: Joi.string().valid(...COMPLAINT_OUTCOMES).required() });
export const complaintListQuery = Joi.object({
  status: Joi.string().valid('open', 'resolved').default('open'),
  limit: Joi.number().integer().min(1).max(50).default(20),
  cursor: Joi.string().pattern(/^[a-f0-9]{24}$/),
});
