import { createHash } from 'node:crypto';

const ACTION = /^[a-z]+(\.[a-z_]+)+$/; // e.g. provider.verified
const OPAQUE_REF = /^[A-Za-z0-9_-]{6,64}$/; // ids, never names or phones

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
    if (typeof value !== 'number' && typeof value !== 'boolean') {
      throw new Error(`audit: meta.${key} must be a number or boolean (counts only)`);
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
