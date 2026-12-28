import { createHash } from 'node:crypto';

const ACTION = /^[a-z]+(\.[a-z_]+)+$/; // e.g. provider.verified
const OPAQUE_REF = /^[A-Za-z0-9_-]{6,64}$/; // ids, never names or phones
// A few named keys may hold a short lower-case code from a fixed list (for example a review reason), never free text.
const CODE_KEYS = new Set(['reason', 'method', 'status', 'from', 'to']);
const CODE_VALUE = /^[a-z_]{1,32}$/;

/**
 * Write one audit entry: who, what, when, from where (hashed). Rejects
 * anything that could carry personal values.
 */
export async function recordAudit(model, entry, { ipSalt, isTestData = false } = {}) {
  const { actorRole, actorRef, action, targetType, targetRef, ip, requestId, meta } = entry;

  if (!ACTION.test(action ?? '')) throw new Error('audit: action must look like "thing.did_this"');
  for (const [label, ref] of [['actorRef', actorRef], ['targetRef', targetRef]]) {
    if (ref !== undefined && !OPAQUE_REF.test(ref)) throw new Error(`audit: ${label} must be an opaque reference`);
  }
  for (const [key, value] of Object.entries(meta ?? {})) {
    const isCode = typeof value === 'string' && CODE_KEYS.has(key) && CODE_VALUE.test(value);
    if (typeof value !== 'number' && typeof value !== 'boolean' && !isCode) {
      throw new Error(`audit: meta.${key} must be a number, a boolean or a short code (counts and codes only)`);
    }
  }

  return model.create({
    actorRole,
    actorRef,
    action,
    targetType,
    targetRef,
    requestId,
    meta,
    isTestData,
    ipHash: ip && ipSalt ? createHash('sha256').update(`${ipSalt}:${ip}`).digest('hex') : undefined,
  });
}
