import jwt from 'jsonwebtoken';
import { createMemoryRepos } from '../../src/repositories/memory.js';
import { createTokenService } from '../../src/services/tokens.js';
import { fakeClock } from '../helpers/makeApp.js';

const SECRET = 'z'.repeat(40);
async function setup() {
  const clock = fakeClock();
  const repos = createMemoryRepos();
  const { userRepo, sessionRepo } = repos;
  const tokens = createTokenService({ secret: SECRET, accessTtlSeconds: 900, refreshTtlDays: 30, sessionRepo, userRepo, clock });
  const user = await userRepo.create({ phone: '+2348031234567', role: 'provider' });
  return { tokens, user, clock, sessionRepo, userRepo, repos };
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('tokens', () => {
  test('a fresh access token verifies and carries role and version', async () => {
    const { tokens, user } = await setup();
    const p = tokens.verifyAccess(tokens.signAccess(user));
    expect(p).toMatchObject({ sub: user.id, role: 'provider', tv: 0, iss: 'soscity' });
  });

  test('expired, tampered, wrong-secret and alg=none tokens are all refused', async () => {
    const { tokens, user } = await setup();
    const good = tokens.signAccess(user);
    const expired = jwt.sign({ role: 'admin', tv: 0 }, SECRET, { subject: user.id, issuer: 'soscity', expiresIn: -10 });
    const [h, p, s] = good.split('.');
    const forgedPayload = b64({ ...JSON.parse(Buffer.from(p, 'base64url')), role: 'admin' });
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: user.id, role: 'admin', tv: 0, iss: 'soscity' })}.`;
    const otherSecret = jwt.sign({ role: 'admin', tv: 0 }, 'w'.repeat(40), { subject: user.id, issuer: 'soscity' });
    for (const bad of [expired, `${h}.${forgedPayload}.${s}`, none, otherSecret, 'garbage', '']) {
      expect(tokens.verifyAccess(bad)).toBeNull();
    }
  });

  test('refresh rotates: the old token stops working once the new one has been used', async () => {
    const { tokens, user } = await setup();
    const first = await tokens.issueSession(user);
    const second = await tokens.refresh(first.refreshToken);
    expect(second.session.refreshToken).not.toBe(first.refreshToken);
    await tokens.refresh(second.session.refreshToken);
    expect(await tokens.refresh(first.refreshToken)).toBeNull();
  });

  test('re-using an old refresh token revokes the whole family', async () => {
    const { tokens, user } = await setup();
    const first = await tokens.issueSession(user);
    const second = await tokens.refresh(first.refreshToken);
    const third = await tokens.refresh(second.session.refreshToken);
    expect(await tokens.refresh(first.refreshToken)).toBeNull(); // replay
    expect(await tokens.refresh(third.session.refreshToken)).toBeNull();
  });

  test('a lost reply: the old token works again, even hours later, and the unused replacement is ended', async () => {
    const { tokens, user, clock } = await setup();
    const first = await tokens.issueSession(user);
    const lost = await tokens.refresh(first.refreshToken); // the phone never hears this
    clock.advance(5 * 3600_000);
    const again = await tokens.refresh(first.refreshToken);
    expect(again.session.refreshToken).toBeTruthy();
    expect(again.session).not.toHaveProperty('id');
    // If the "lost" token turns up after all, two people hold tokens: end everything.
    expect(await tokens.refresh(lost.session.refreshToken)).toBeNull();
    expect(await tokens.refresh(again.session.refreshToken)).toBeNull();
  });

  test('no second chance for admins, after signing out everywhere, or after the token expires', async () => {
    const { tokens, user, clock, userRepo } = await setup();
    const admin = await userRepo.create({ phone: '+2348099990000', role: 'admin' });
    const a = await tokens.issueSession(admin);
    await tokens.refresh(a.refreshToken);
    expect(await tokens.refresh(a.refreshToken)).toBeNull();
    const b = await tokens.issueSession(user);
    await tokens.refresh(b.refreshToken);
    await tokens.revokeAll(user.id);
    expect(await tokens.refresh(b.refreshToken)).toBeNull();
    const c = await tokens.issueSession(user);
    await tokens.refresh(c.refreshToken);
    clock.advance(31 * 86_400_000);
    expect(await tokens.refresh(c.refreshToken)).toBeNull();
  });

  test('refresh tokens expire after 30 days and are stored only as hashes', async () => {
    const { tokens, user, clock, sessionRepo } = await setup();
    const s = await tokens.issueSession(user);
    const stored = await sessionRepo.findByHash(await import('../../src/utils/crypto.js').then((m) => m.sha256(s.refreshToken)));
    expect(JSON.stringify(stored)).not.toContain(s.refreshToken);
    clock.advance(31 * 86_400_000);
    expect(await tokens.refresh(s.refreshToken)).toBeNull();
  });

  test('suspended users cannot refresh', async () => {
    const { tokens, user, repos } = await setup();
    const s = await tokens.issueSession(user);
    repos._stores.users.get(user.id).status = 'suspended';
    expect(await tokens.refresh(s.refreshToken)).toBeNull();
  });
});
