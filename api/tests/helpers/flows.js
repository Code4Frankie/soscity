import request from 'supertest';
import { createPasswordService } from '../../src/services/password.js';

export const NUMBER = '08031234567';
export const E164 = '+2348031234567';
export const GOOD_PASSWORD = 'Correct-Horse-42';

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

export async function requestCode(t, phone = NUMBER, purpose = 'login') {
  return request(t.app).post('/auth/otp/request').send({ phone, purpose });
}

/** Customer sign-in through the real routes. Returns the verify response. */
export async function customerSignIn(t, phone = NUMBER) {
  await requestCode(t, phone, 'login');
  const e164 = phone.startsWith('0') ? `+234${phone.slice(1)}` : phone;
  return request(t.app).post('/auth/otp/verify').send({ phone, code: t.sms.lastCode(e164) });
}

export async function registerProvider(t, { phone = '08051112222', password = GOOD_PASSWORD, accountType = 'artisan', email } = {}) {
  await requestCode(t, phone, 'register');
  const e164 = `+234${phone.slice(1)}`;
  const body = { phone, code: t.sms.lastCode(e164), password, accountType };
  if (email) body.email = email;
  return request(t.app).post('/auth/register/provider').send(body);
}

/** Admins are created by script in real life; tests insert one directly. */
export async function makeAdmin(t, { phone = '+2348099990000', password = GOOD_PASSWORD, mustChangePassword = false } = {}) {
  const passwords = createPasswordService({ rounds: 4 });
  const user = await t.repos.userRepo.create({
    phone, role: 'admin', passwordHash: await passwords.hash(password), mustChangePassword,
  });
  return { user, password, phone };
}

export const loginAs = (t, identifier, password) => request(t.app).post('/auth/login').send({ identifier, password });
