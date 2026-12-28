const KEY = 'soscity.session';

const read = (store) => { try { return JSON.parse(store?.getItem(KEY) ?? 'null'); } catch { return null; } };
const write = (store, value) => { try { store.setItem(KEY, JSON.stringify(value)); return true; } catch { return false; } };
const remove = (store) => { try { store?.removeItem(KEY); } catch { /* nothing to do */ } };

/**
 * Sign-in state. Normally it lives in `tab` storage and ends when the tab closes, which suits shared phones.
 * Someone may choose to stay signed in on their own phone: then it moves to `lasting` storage. Admins never can.
 */
export function createSessionStore(tab, lasting = null) {
  let memory = null; // fallback when storage is blocked (private mode)
  const kept = () => !read(tab) && Boolean(read(lasting));
  return {
    get: () => read(tab) ?? read(lasting) ?? memory,
    kept,
    canKeep: () => Boolean(lasting),
    /** Signing in passes keep = true or false. Leaving it out (a quiet renewal) keeps the session where it is. */
    set(session, { keep = kept() } = {}) {
      memory = null;
      if (keep && session.user.role !== 'admin' && lasting && write(lasting, session)) { remove(tab); return; }
      remove(lasting);
      if (!write(tab, session)) memory = session;
    },
    clear() {
      memory = null;
      remove(tab);
      remove(lasting);
    },
  };
}
