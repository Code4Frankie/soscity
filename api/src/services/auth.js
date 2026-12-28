import { AppError } from '../utils/errors.js';
import { normalisePhone } from '../utils/phone.js';
import { LOGIN_MAX_ATTEMPTS, LOCK_MS } from '../config/auth.js';

// One message per failure kind, whatever the real reason, so nothing reveals whether an account exists.
const invalidLogin = () => new AppError(401, 'INVALID_CREDENTIALS',
  'The phone, email or password is not correct, or the account is temporarily locked. Please try again later.');
const invalidCode = () => new AppError(401, 'INVALID_CODE',
  'That code is not correct or has expired. Please request a new one.');
const registrationFailed = () => new AppError(400, 'REGISTRATION_FAILED',
  'We could not complete your registration. Please check your details, or try signing in instead.');

export const toPublicUser = (u) => ({
  id: u.id, role: u.role, phone: u.phone ?? null, contactPhone: u.contactPhone ?? null, email: u.email ?? null,
  accountType: u.accountType ?? null, mustChangePassword: Boolean(u.mustChangePassword),
});
const sessionUser = (u) => ({ id: u.id, role: u.role, mustChangePassword: Boolean(u.mustChangePassword) });

export function createAuthService({
  userRepo, otp, passwords, tokens, audit, notifications, logger, phoneCodesAvailable, emailCodesAvailable = false, markTestData = false,
  clock = () => new Date(),
}) {
  const isOpen = (user) => !user || (user.role === 'customer' && user.status === 'active');

  async function requestEmailCode(email, ctx) {
    if (!emailCodesAvailable) throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Email codes are not available yet. Please try again later.');
    // Providers and admins have passwords, so an email code never opens their accounts.
    const result = isOpen(await userRepo.findByEmail(email)) ? await otp.request(email, 'login', { byEmail: true }) : { sent: false };
    await audit({ ctx, actorRole: 'anonymous', action: 'auth.otp_requested', meta: { sent: result.sent, byEmail: true } });
    return result;
  }

  return {
    async requestOtp({ phone, email, purpose, ctx }) {
      if (email) return requestEmailCode(email, ctx);
      if (!phoneCodesAvailable) {
        throw new AppError(503, 'SMS_UNAVAILABLE', 'Phone codes are not available yet. Please try again later.');
      }
      const existing = await userRepo.findByPhone(phone);
      const allowed = {
        login: isOpen(existing),
        register: !existing,
        reset: existing?.role === 'provider' && existing.status === 'active', // admins get a new password from the owner
      }[purpose];
      const result = allowed ? await otp.request(phone, purpose) : { sent: false };
      await audit({ ctx, actorRole: 'anonymous', action: 'auth.otp_requested', meta: { sent: result.sent } });
      return result;
    },

    /** Customers sign in with a code only (no password), by phone or by email. The first successful code creates the account. */
    async verifyCustomerOtp({ phone, email, code, ctx }) {
      const find = () => (email ? userRepo.findByEmail(email) : userRepo.findByPhone(phone));
      const failed = async () => {
        await audit({ ctx, actorRole: 'anonymous', action: 'auth.login_failed', meta: { viaCode: true } });
        throw invalidCode();
      };
      if (!(await otp.verify(email ?? phone, 'login', code))) return failed();

      let user = await find();
      if (!isOpen(user)) return failed();
      let created = false;
      if (!user) {
        try {
          const proven = email ? { email, emailVerifiedAt: clock() } : { phone, phoneVerifiedAt: clock() };
          user = await userRepo.create({ ...proven, role: 'customer', isTestData: markTestData });
          created = true;
        } catch (err) {
          if (err.code !== 'DUPLICATE') throw err;
          user = await find();
          if (!user || user.role !== 'customer') return failed();
        }
      }
      const session = await tokens.issueSession(user);
      await audit({
        ctx, actorRole: 'customer', actorRef: user.id, action: created ? 'user.registered' : 'auth.login_succeeded',
        targetType: 'user', targetRef: user.id, meta: { viaCode: true },
      });
      return { ...session, user: sessionUser(user) };
    },

    async registerProvider({ phone, code, password, accountType, email, ctx }) {
      if (!(await otp.verify(phone, 'register', code))) throw registrationFailed();
      const data = {
        phone, role: 'provider', accountType, passwordHash: await passwords.hash(password),
        phoneVerifiedAt: clock(), isTestData: markTestData,
      };
      if (email) data.email = email;
      let user;
      try {
        user = await userRepo.create(data);
      } catch (err) {
        if (err.code === 'DUPLICATE') throw registrationFailed();
        throw err;
      }
      const session = await tokens.issueSession(user);
      await audit({
        ctx, actorRole: 'provider', actorRef: user.id, action: 'user.registered',
        targetType: 'user', targetRef: user.id, meta: { viaCode: true },
      });
      return { ...session, user: sessionUser(user) };
    },

    /** A provider who forgot their password proves the phone is theirs. Every other sign-in ends. */
    async resetPassword({ phone, code, newPassword, ctx }) {
      const proven = await otp.verify(phone, 'reset', code);
      const user = proven && await userRepo.findByPhone(phone);
      if (!user || user.role !== 'provider' || user.status !== 'active') {
        await audit({ ctx, actorRole: 'anonymous', action: 'auth.login_failed', meta: { viaCode: true } });
        throw invalidCode();
      }
      const updated = await userRepo.setPassword(user.id, await passwords.hash(newPassword));
      await tokens.revokeAll(user.id);
      const session = await tokens.issueSession(updated);
      await audit({ ctx, actorRole: 'provider', actorRef: user.id, action: 'auth.password_reset', targetType: 'user', targetRef: user.id });
      notifications.passwordReset(user);
      return { ...session, user: sessionUser(updated) };
    },

    /** Password sign-in for providers and admins. */
    async login({ identifier, password, ctx }) {
      const id = identifier.trim();
      let user = null;
      if (id.includes('@')) user = await userRepo.findByEmail(id.toLowerCase());
      else {
        const phone = normalisePhone(id);
        if (phone) user = await userRepo.findByPhone(phone);
      }
      const now = clock();

      const fail = async (actorRef) => {
        await audit({ ctx, actorRole: 'anonymous', actorRef, action: 'auth.login_failed', meta: { viaCode: false } });
        throw invalidLogin();
      };

      if (!user || !user.passwordHash || user.role === 'customer' || user.status !== 'active') {
        await passwords.dummyVerify(password);
        return fail(user?.id);
      }
      if (user.lockedUntil && user.lockedUntil > now) {
        await passwords.dummyVerify(password);
        await audit({ ctx, actorRole: 'anonymous', actorRef: user.id, action: 'auth.login_blocked', meta: { locked: true } });
        throw invalidLogin();
      }
      if (!(await passwords.verify(password, user.passwordHash))) {
        const r = await userRepo.registerFailedLogin(user.id, { max: LOGIN_MAX_ATTEMPTS, lockMs: LOCK_MS, now });
        if (r.locked) {
          logger?.warn('security_alert', { type: 'account_locked' });
          await audit({ ctx, actorRole: 'system', actorRef: user.id, action: 'auth.account_locked', targetType: 'user', targetRef: user.id });
        }
        return fail(user.id);
      }
      if (user.failedLogins > 0 || user.lockedUntil) await userRepo.resetLoginFailures(user.id);
      const session = await tokens.issueSession(user);
      await audit({
        ctx, actorRole: user.role, actorRef: user.id, action: 'auth.login_succeeded',
        targetType: 'user', targetRef: user.id, meta: { viaCode: false },
      });
      return { ...session, user: sessionUser(user) };
    },

    async refresh({ refreshToken, ctx }) {
      const result = await tokens.refresh(refreshToken);
      if (!result) throw new AppError(401, 'INVALID_SESSION', 'Your session has expired. Please sign in again.');
      await audit({
        ctx, actorRole: result.user.role, actorRef: result.user.id, action: 'auth.session_refreshed',
        targetType: 'user', targetRef: result.user.id,
      });
      return { ...result.session, user: sessionUser(result.user) };
    },

    async logout({ user, refreshToken, ctx }) {
      await tokens.revokeToken(refreshToken, user.id);
      await audit({ ctx, actorRole: user.role, actorRef: user.id, action: 'auth.logout', targetType: 'user', targetRef: user.id });
    },

    /** For a lost or stolen phone. Access tokens already handed out run out by themselves within 15 minutes. */
    async logoutAll({ user, ctx }) {
      await tokens.revokeAll(user.id);
      await audit({ ctx, actorRole: user.role, actorRef: user.id, action: 'auth.logout_all', targetType: 'user', targetRef: user.id });
    },

    async changePassword({ user: caller, currentPassword, newPassword, ctx }) {
      const user = await userRepo.findById(caller.id);
      if (!user?.passwordHash) throw new AppError(404, 'NOT_FOUND', 'We could not find what you asked for.');
      const now = clock();
      if (user.lockedUntil && user.lockedUntil > now) {
        throw new AppError(429, 'TEMPORARILY_LOCKED', 'Too many wrong attempts. Please try again later.');
      }
      if (!(await passwords.verify(currentPassword, user.passwordHash))) {
        const r = await userRepo.registerFailedLogin(user.id, { max: LOGIN_MAX_ATTEMPTS, lockMs: LOCK_MS, now });
        if (r.locked) logger?.warn('security_alert', { type: 'account_locked' });
        throw new AppError(400, 'CURRENT_PASSWORD_INCORRECT', 'Your current password is not correct.');
      }
      if (await passwords.verify(newPassword, user.passwordHash)) {
        throw new AppError(400, 'PASSWORD_UNCHANGED', 'Please choose a new password that is different from your current one.');
      }
      const updated = await userRepo.setPassword(user.id, await passwords.hash(newPassword));
      await tokens.revokeAll(user.id); // every old refresh token stops working
      const session = await tokens.issueSession(updated);
      await audit({
        ctx, actorRole: user.role, actorRef: user.id, action: 'auth.password_changed',
        targetType: 'user', targetRef: user.id,
      });
      return { ...session, user: sessionUser(updated) };
    },

    /** A number people can call, from someone who signs in by email. It is always shown as not checked. */
    async setContactPhone({ user, phone, ctx }) {
      if (!(await userRepo.setContactPhone(user.id, phone))) {
        throw new AppError(409, 'PHONE_ALREADY_CHECKED', 'Your number was checked when you signed in, so it cannot be changed here.');
      }
      await audit({ ctx, actorRole: 'customer', actorRef: user.id, action: 'user.contact_phone_set', targetType: 'user', targetRef: user.id });
      return toPublicUser(await userRepo.findById(user.id));
    },

    async me(callerId) {
      const user = await userRepo.findById(callerId);
      if (!user) throw new AppError(404, 'NOT_FOUND', 'We could not find what you asked for.');
      return toPublicUser(user);
    },
  };
}
