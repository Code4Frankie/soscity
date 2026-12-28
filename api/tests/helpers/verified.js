import request from 'supertest';
import { registerProvider, bearer } from './flows.js';
import { FULL_PROFILE } from './samples.js';

/** A provider with a verified profile, made through the real routes except for the approval itself. */
export async function verifiedProvider(t, { phone = '08051112222', ...profile } = {}) {
  const session = (await registerProvider(t, { phone })).body;
  const saved = await request(t.app).put('/providers/me/profile').set(bearer(session.accessToken)).send({ ...FULL_PROFILE, ...profile });
  await t.repos.profileRepo.setStatus(saved.body.id, 'verified');
  return { id: saved.body.id, session, auth: bearer(session.accessToken) };
}
