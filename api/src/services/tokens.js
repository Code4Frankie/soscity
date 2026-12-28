import jwt from 'jsonwebtoken';
import { randomToken, sha256 } from '../utils/crypto.js';

const ISSUER = 'soscity';

export function createTokenService({
  secret, accessTtlSeconds, refreshTtlDays, sessionRepo, userRepo, clock = () => new Date(),
}) {
  const signAccess = (user) => jwt.sign(
    { role: user.role, tv: user.tokenVersion },
    secret,
    { algorithm: 'HS256', issuer: ISSUER, subject: user.id, expiresIn: accessTtlSeconds },
  );

  async function createSession(user) {
    const refreshToken = randomToken();
    const { id } = await sessionRepo.create({
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(clock().getTime() + refreshTtlDays * 86_400_000),
    });
    return { id, accessToken: signAccess(user), refreshToken, tokenType: 'Bearer', expiresIn: accessTtlSeconds };
  }
  async function issueSession(user) {
    const { id: _id, ...session } = await createSession(user);
    return session;
  }

  return {
    issueSession,
    signAccess,

    /** Returns the payload, or null for anything wrong (expired, tampered, wrong algorithm). */
    verifyAccess(token) {
      try {
        return jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER });
      } catch {
        return null;
      }
    },

    /**
     * Rotating refresh. Each token is replaced when used. If the reply is lost on a weak network, the phone still holds
     * the old token, so that one is accepted again while its replacement has never been used; the replacement is ended,
     * so only one chain is ever live. Any other re-use of an old token ends every session of that user.
     * Admins get no second chance.
     */
    async refresh(rawToken) {
      const session = await sessionRepo.findByHash(sha256(rawToken));
      if (!session) return null;
      const user = await userRepo.findById(session.userId);
      if (session.revokedAt) {
        const lostReply = session.replacedBy && user?.role !== 'admin' && await sessionRepo.revoke(session.replacedBy);
        if (!lostReply) {
          await sessionRepo.revokeAllForUser(session.userId);
          return null;
        }
      }
      if (session.expiresAt <= clock()) return null;
      if (!session.revokedAt && !(await sessionRepo.revoke(session.id))) return null;
      if (!user || user.status !== 'active') return null;
      const { id, ...next } = await createSession(user);
      await sessionRepo.setReplacedBy(session.id, id);
      return { user, session: next };
    },

    async revokeToken(rawToken, userId) {
      const session = await sessionRepo.findByHash(sha256(rawToken));
      if (session && session.userId === userId) await sessionRepo.revoke(session.id);
    },

    revokeAll: (userId) => sessionRepo.revokeAllForUser(userId),
  };
}
