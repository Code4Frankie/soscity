import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const deriveKey = (secret, label) => createHmac('sha256', secret).update(label).digest();
export const hmac = (key, value) => createHmac('sha256', key).update(value).digest('hex');
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const randomCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const randomToken = () => randomBytes(32).toString('base64url');
// Looks like a Mongo ObjectId and, like one, increases over time (4-byte seconds + 5 random bytes + 3-byte counter),
// so "newest first" ordering is stable even for entries created in the same millisecond.
let counter = randomBytes(3).readUIntBE(0, 3);
const PROCESS_RANDOM = randomBytes(5).toString('hex');
export const newId = () => {
  counter = (counter + 1) % 0x1000000;
  return Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') + PROCESS_RANDOM + counter.toString(16).padStart(6, '0');
};

export function safeEqualHex(a, b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}
