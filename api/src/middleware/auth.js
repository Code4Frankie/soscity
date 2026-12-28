import { AppError, notFound } from '../utils/errors.js';

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');

// A user with a temporary password may only do these until the password is changed.
const PASSWORD_CHANGE_EXEMPT = new Set(['/me', '/auth/password/change', '/auth/logout']);

export function createAuthenticate({ tokens, userRepo }) {
  return async (req, res, next) => {
    const match = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
    const payload = match ? tokens.verifyAccess(match[1]) : null;
    if (!payload) return next(unauthenticated());
    const user = await userRepo.findById(payload.sub);
    // tokenVersion changes on password change, so older access tokens stop working at once.
    if (!user || user.status !== 'active' || user.tokenVersion !== payload.tv) return next(unauthenticated());
    req.user = { id: user.id, role: user.role, mustChangePassword: Boolean(user.mustChangePassword) };
    return next();
  };
}

/**
 * For public routes that also work signed in: sets req.user for a valid session and otherwise carries on as a guest.
 * An expired sign-in must never stop someone asking for help.
 */
export function createIdentify({ tokens, userRepo }) {
  const authenticate = createAuthenticate({ tokens, userRepo });
  return (req, res, next) => authenticate(req, res, () => next());
}

/** access: 'authenticated' (any signed-in role) or an array of allowed roles. Wrong role = the same 404 as a missing route. */
export function requireAccess(access, path) {
  return (req, res, next) => {
    if (access !== 'authenticated' && !access.includes(req.user.role)) return next(notFound());
    if (req.user.mustChangePassword && !PASSWORD_CHANGE_EXEMPT.has(path)) {
      return next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please change your temporary password before continuing.'));
    }
    return next();
  };
}
