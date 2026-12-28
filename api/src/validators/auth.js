import Joi from 'joi';
import { normalisePhone } from '../utils/phone.js';

const phone = Joi.string().max(20).custom((v, h) => normalisePhone(v) ?? h.error('any.invalid')).required();
const code = Joi.string().pattern(/^\d{6}$/).required();

const COMMON = new Set(['password', 'password1', 'password12', 'password123', 'passw0rd123', '1234567890', '0123456789', 'qwertyuiop', 'admin12345', 'iloveyou123', 'welcome123']);
// bcrypt only reads the first 72 bytes, so longer passwords are refused rather than silently cut.
export const newPassword = Joi.string().min(10).max(72).custom((v, h) => (COMMON.has(v.toLowerCase()) ? h.error('any.invalid') : v)).required();

export const otpRequestSchema = Joi.object({ phone, purpose: Joi.string().valid('login', 'register', 'reset').required() });
export const otpVerifySchema = Joi.object({ phone, code });
export const registerProviderSchema = Joi.object({
  phone, code, password: newPassword,
  accountType: Joi.string().valid('corporate', 'artisan').required(),
  email: Joi.string().email().max(254).lowercase(),
});
export const resetPasswordSchema = Joi.object({ phone, code, newPassword });
export const loginSchema = Joi.object({
  identifier: Joi.string().trim().min(3).max(254).required(),
  password: Joi.string().min(1).max(200).required(),
});
export const refreshSchema = Joi.object({ refreshToken: Joi.string().min(20).max(200).required() });
export const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().min(1).max(200).required(),
  newPassword,
});
