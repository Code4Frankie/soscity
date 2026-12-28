import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';
import { registerProvider, makeAdmin, loginAs, bearer, GOOD_PASSWORD } from '../helpers/flows.js';
import {
  openPage, memoryStorage, saveSession, tick, submit, waitFor,
} from './harness.js';

export const PROFILE = {
  displayName: 'Ada Rapid Tow', description: 'We tow cars across Lagos at any hour.', categories: ['towing-recovery'],
  coverage: [{ city: 'lagos', areas: ['ikeja', 'lekki'] }], contactPhones: ['08031234567'], availability: { is24Hours: true },
};

/** A fresh app with demo mode on, so the sign-in pages can read the code from the screen. */
export const newApp = (env = {}, opts) => makeApp({ DEMO_MODE: 'true', ...env }, opts);

export async function providerSession(t, opts) {
  const res = await registerProvider(t, opts);
  return res.body;
}

export async function adminSession(t, opts) {
  const admin = await makeAdmin(t, opts);
  const res = await loginAs(t, admin.phone, GOOD_PASSWORD);
  return { session: res.body, admin };
}

/** A provider with a submitted, complete profile (through the API, quickly). */
export async function submittedProvider(t, { phone = '08051112222', profile = PROFILE, accountType = 'artisan' } = {}) {
  const session = await providerSession(t, { phone, accountType });
  const saved = await request(t.app).put('/providers/me/profile').set(bearer(session.accessToken)).send(profile);
  await request(t.app).post('/providers/me/profile/submit').set(bearer(session.accessToken)).send({});
  return { session, id: saved.body.id };
}

export async function pageAs(file, t, session, extra = {}) {
  const storage = extra.storage ?? memoryStorage();
  if (session) saveSession(storage, session);
  return openPage(file, { app: t.app, storage, ...extra });
}

export { openPage, memoryStorage, saveSession, tick, submit, waitFor };
