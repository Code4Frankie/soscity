import { validate } from '../validators/validate.js';
import {
  otpRequestSchema, otpVerifySchema, registerProviderSchema, loginSchema, refreshSchema, changePasswordSchema, resetPasswordSchema, contactPhoneSchema,
} from '../validators/auth.js';
import { noBodySchema } from '../validators/providerProfile.js';

const ctx = (req) => ({ ip: req.ip, requestId: req.id });

/** Routes stay thin: validate, call the service, shape the response. */
export function registerAuthRoutes(route, { auth, authLimiter }) {
  route('post', '/auth/otp/request', 'public', authLimiter, validate(otpRequestSchema), async (req, res) => {
    const r = await auth.requestOtp({ ...req.body, ctx: ctx(req) });
    res.status(202).json({
      status: 'accepted',
      message: `If this ${req.body.email ? 'address' : 'number'} can receive codes, a code is on its way.`,
      ...(r.demoCode ? { demoCode: r.demoCode } : {}), // demo mode only
    });
  });

  route('post', '/auth/otp/verify', 'public', authLimiter, validate(otpVerifySchema), async (req, res) => {
    res.json(await auth.verifyCustomerOtp({ ...req.body, ctx: ctx(req) }));
  });

  route('post', '/auth/register/provider', 'public', authLimiter, validate(registerProviderSchema), async (req, res) => {
    res.status(201).json(await auth.registerProvider({ ...req.body, ctx: ctx(req) }));
  });

  route('post', '/auth/password/reset', 'public', authLimiter, validate(resetPasswordSchema), async (req, res) => {
    res.json(await auth.resetPassword({ ...req.body, ctx: ctx(req) }));
  });

  route('post', '/auth/login', 'public', authLimiter, validate(loginSchema), async (req, res) => {
    res.json(await auth.login({ ...req.body, ctx: ctx(req) }));
  });

  route('post', '/auth/refresh', 'public', authLimiter, validate(refreshSchema), async (req, res) => {
    res.json(await auth.refresh({ ...req.body, ctx: ctx(req) }));
  });

  route('post', '/auth/logout', 'authenticated', validate(refreshSchema), async (req, res) => {
    await auth.logout({ user: req.user, refreshToken: req.body.refreshToken, ctx: ctx(req) });
    res.status(204).end();
  });

  route('post', '/auth/logout-all', 'authenticated', validate(noBodySchema), async (req, res) => {
    await auth.logoutAll({ user: req.user, ctx: ctx(req) });
    res.status(204).end();
  });

  route('post', '/auth/password/change', ['provider', 'admin'], validate(changePasswordSchema), async (req, res) => {
    res.json(await auth.changePassword({ user: req.user, ...req.body, ctx: ctx(req) }));
  });

  route('put', '/me/contact-phone', ['customer'], validate(contactPhoneSchema), async (req, res) => {
    res.json(await auth.setContactPhone({ user: req.user, phone: req.body.phone, ctx: ctx(req) }));
  });

  route('get', '/me', 'authenticated', async (req, res) => {
    res.json(await auth.me(req.user.id));
  });
}
