import { newId } from '../utils/crypto.js';

const dup = () => Object.assign(new Error('duplicate'), { code: 'DUPLICATE' });

/** In-memory repositories: used by tests and by local development without MongoDB. Never for production. */
export function createMemoryRepos() {
  const users = new Map();
  const otps = new Map();
  const sessions = new Map();
  const profiles = new Map();
  const requests = new Map();
  const circles = new Map();
  const alerts = new Map();
  const complaints = new Map();
  const counters = new Map();
  const audits = [];
  const copy = (o) => (o ? { ...o } : null);

  const userRepo = {
    async findById(id) { return copy(users.get(id)); },
    async findByPhone(phone) { return copy([...users.values()].find((u) => u.phone === phone)); },
    async findByEmail(email) { return copy([...users.values()].find((u) => u.email === email)); },
    async create(data) {
      if (data.phone && await this.findByPhone(data.phone)) throw dup();
      if (data.email && await this.findByEmail(data.email)) throw dup();
      const user = {
        id: newId(), phone: null, email: null, passwordHash: null, accountType: null, status: 'active',
        failedLogins: 0, lockedUntil: null, tokenVersion: 0, mustChangePassword: false,
        phoneVerifiedAt: null, isTestData: false, createdAt: new Date(), ...data,
      };
      users.set(user.id, user);
      return copy(user);
    },
    async registerFailedLogin(id, { max, lockMs, now }) {
      const u = users.get(id);
      u.failedLogins += 1;
      if (u.failedLogins >= max) {
        u.failedLogins = 0;
        u.lockedUntil = new Date(now.getTime() + lockMs);
        return { locked: true, lockedUntil: u.lockedUntil };
      }
      return { locked: false, lockedUntil: null };
    },
    async resetLoginFailures(id) {
      const u = users.get(id);
      u.failedLogins = 0;
      u.lockedUntil = null;
    },
    /** Only for accounts with no checked number. */
    async setContactPhone(id, contactPhone) {
      const u = users.get(id);
      if (!u || u.phone) return false;
      u.contactPhone = contactPhone;
      return true;
    },
    async setPassword(id, passwordHash, { mustChangePassword = false } = {}) {
      const u = users.get(id);
      Object.assign(u, { passwordHash, mustChangePassword, failedLogins: 0, lockedUntil: null, tokenVersion: u.tokenVersion + 1 });
      return copy(u);
    },
  };

  const otpRepo = {
    async create(data) {
      const c = { id: newId(), attempts: 0, consumedAt: null, createdAt: data.createdAt ?? new Date(), ...data };
      otps.set(c.id, c);
      return copy(c);
    },
    async latestCreatedAt(phoneHash) {
      const list = [...otps.values()].filter((c) => c.phoneHash === phoneHash).map((c) => c.createdAt);
      return list.length ? new Date(Math.max(...list.map(Number))) : null;
    },
    async countSince(phoneHash, since) {
      return [...otps.values()].filter((c) => c.phoneHash === phoneHash && c.createdAt >= since).length;
    },
    async findActive(phoneHash, purpose, now) {
      const list = [...otps.values()]
        .filter((c) => c.phoneHash === phoneHash && c.purpose === purpose && !c.consumedAt && c.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt);
      return copy(list[0]);
    },
    async incrementAttempts(id) { const c = otps.get(id); c.attempts += 1; return c.attempts; },
    async consume(id) {
      const c = otps.get(id);
      if (c.consumedAt) return false;
      c.consumedAt = new Date();
      return true;
    },
  };

  const sessionRepo = {
    async create(data) {
      const s = { id: newId(), revokedAt: null, replacedBy: null, createdAt: new Date(), ...data };
      sessions.set(s.id, s);
      return copy(s);
    },
    async findByHash(tokenHash) { return copy([...sessions.values()].find((s) => s.tokenHash === tokenHash)); },
    async revoke(id) {
      const s = sessions.get(id);
      if (!s || s.revokedAt) return false;
      s.revokedAt = new Date();
      return true;
    },
    async setReplacedBy(id, replacedBy) { sessions.get(id).replacedBy = replacedBy; },
    async revokeAllForUser(userId) {
      for (const s of sessions.values()) if (s.userId === userId && !s.revokedAt) s.revokedAt = new Date();
    },
  };

  const profileRepo = {
    async findByUserId(userId) { return copy([...profiles.values()].find((p) => p.userId === userId)); },
    async upsertForUser(userId, data) {
      const existing = [...profiles.values()].find((p) => p.userId === userId);
      if (existing) {
        Object.assign(existing, data, { updatedAt: new Date() });
        return copy(existing);
      }
      const profile = {
        id: newId(), userId, submittedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data,
      };
      profiles.set(profile.id, profile);
      return copy(profile);
    },
    async setStatus(id, status, patch = {}) {
      const p = profiles.get(id);
      Object.assign(p, patch, { status, updatedAt: new Date() });
      return copy(p);
    },
    async findById(id) { return copy(profiles.get(id)); },
    /** Moves a profile only if it is currently in one of the `from` states. Returns null when it is not. */
    async setStatusIf(id, from, status, patch = {}) {
      const p = profiles.get(id);
      if (!p || !from.includes(p.status)) return null;
      Object.assign(p, patch, { status, updatedAt: new Date() });
      return copy(p);
    },
    async list({ status = 'all', kind = 'provider', limit = 20, cursor = null } = {}) {
      let items = [...profiles.values()].filter((p) => (status === 'all' || p.status === status) && (p.kind ?? 'provider') === kind);
      items.sort((a, b) => (b.updatedAt - a.updatedAt) || (a.id < b.id ? 1 : -1));
      if (cursor) {
        const [ms, id] = cursor.split('.');
        items = items.filter((p) => p.updatedAt.getTime() < Number(ms) || (p.updatedAt.getTime() === Number(ms) && p.id < id));
      }
      const page = items.slice(0, limit);
      const last = page[page.length - 1];
      return { items: page.map(copy), nextCursor: items.length > limit ? `${last.updatedAt.getTime()}.${last.id}` : null };
    },
  };

  /** Verified entries that match every given filter, in a steady order (oldest first) so paging never skips. */
  profileRepo.search = async ({ category, city, area, open, allDay = false, limit = 20, cursor = null }) => {
    const matches = [...profiles.values()].filter((p) => p.status === 'verified'
      && (!category || p.categories.includes(category))
      && (!city || p.coverage.some((c) => c.city === city && (!area || c.citywide || c.areas.includes(area))))
      && (!allDay || p.availability.is24Hours)
      && (!open || p.availability.is24Hours
        || p.availability.hours.some((h) => h.day === open.day && h.open <= open.time && h.close > open.time))
      && (!cursor || p.id > cursor));
    matches.sort((a, b) => (a.id < b.id ? -1 : 1));
    const items = matches.slice(0, limit).map(copy);
    return { items, nextCursor: matches.length > limit ? items[items.length - 1].id : null };
  };

  const newest = (key) => (a, b) => (b[key] - a[key]) || (a.id < b.id ? 1 : -1);
  const openTo = (r, profileId, since) => r.status === 'open' && r.createdAt > since
    && !r.releasedBy.includes(profileId) && [null, profileId].includes(r.targetProfileId);
  const requestRepo = {
    async create(data) {
      const r = {
        id: newId(), status: 'open', customerId: null, targetProfileId: null, profileId: null, releasedBy: [], alerted: 0,
        name: null, details: '', landmark: null, position: null, acceptedAt: null, closedAt: null, isTestData: false,
        createdAt: new Date(), ...data,
      };
      requests.set(r.id, r);
      return copy(r);
    },
    async findById(id) { return copy(requests.get(id)); },
    async findByTokenHash(tokenHash) { return copy([...requests.values()].find((r) => r.tokenHash === tokenHash)); },
    async countOpenByPhone(phone, since) {
      return [...requests.values()].filter((r) => r.phone === phone && r.status === 'open' && r.createdAt > since).length;
    },
    /** Open requests one provider may take: the right service and place, not turned down before, and not sent to someone else. */
    async listOpenFor({ profileId, categories, coverage, since, limit = 50 }) {
      return [...requests.values()].filter((r) => openTo(r, profileId, since) && categories.includes(r.category)
        && coverage.some((c) => c.city === r.city && (c.citywide || c.areas.includes(r.area))))
        .sort(newest('createdAt')).slice(0, limit).map(copy);
    },
    async listByProvider(profileId, limit = 50) {
      return [...requests.values()].filter((r) => r.profileId === profileId).sort(newest('acceptedAt')).slice(0, limit).map(copy);
    },
    async listByCustomer(customerId, limit = 20) {
      return [...requests.values()].filter((r) => r.customerId === customerId).sort(newest('createdAt')).slice(0, limit).map(copy);
    },
    async accept(id, { profileId, since, now }) {
      const r = requests.get(id);
      if (!r || !openTo(r, profileId, since)) return null;
      Object.assign(r, { status: 'accepted', profileId, acceptedAt: now });
      return copy(r);
    },
    async move(id, { from, profileId, set, releasedBy }) {
      const r = requests.get(id);
      if (!r || !from.includes(r.status) || (profileId && r.profileId !== profileId)) return null;
      Object.assign(r, set);
      if (releasedBy && !r.releasedBy.includes(releasedBy)) r.releasedBy = [...r.releasedBy, releasedBy];
      return copy(r);
    },
  };

  requestRepo.addAlerted = async (id, n) => { requests.get(id).alerted += n; };

  const complaintRepo = {
    async create(data) {
      const c = { id: newId(), status: 'open', details: '', phone: null, outcome: null, resolvedAt: null, isTestData: false, createdAt: new Date(), ...data };
      complaints.set(c.id, c);
      return copy(c);
    },
    async list({ status = 'open', limit = 20, cursor = null } = {}) {
      const rows = [...complaints.values()].filter((c) => c.status === status && (!cursor || c.id < cursor)).sort((a, b) => (a.id < b.id ? 1 : -1));
      const items = rows.slice(0, limit).map(copy);
      return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
    },
    async resolve(id, patch) {
      const c = complaints.get(id);
      if (c?.status !== 'open') return null;
      Object.assign(c, patch, { status: 'resolved' });
      return copy(c);
    },
  };

  const counterRepo = {
    /** Adds one, unless that would pass the limit. Returns false when the limit is reached. */
    async take(key, limit) {
      const n = counters.get(key) ?? 0;
      if (n >= limit) return false;
      counters.set(key, n + 1);
      return true;
    },
  };

  const deep = (o) => (o ? structuredClone(o) : null);
  const circleRepo = {
    async create(data) {
      const c = { id: newId(), kind: 'circle', leaders: [], pending: [], inviteHash: null, inviteExpiresAt: null, isTestData: false, ...structuredClone(data) };
      circles.set(c.id, c);
      return deep(c);
    },
    async findById(id) { return deep(circles.get(id)); },
    async listForUser(userId) {
      return [...circles.values()].filter((c) => c.members.some((m) => m.userId === userId)).sort((a, b) => (a.id < b.id ? -1 : 1)).map(deep);
    },
    async setInvite(id, inviteHash, inviteExpiresAt) { Object.assign(circles.get(id), { inviteHash, inviteExpiresAt }); },
    /** Adds someone only if the invite is live, there is room, and they are not already in. */
    async join({ inviteHash, now, max, member }) {
      const c = [...circles.values()].find((x) => x.inviteHash === inviteHash && x.kind !== 'cluster');
      if (!c || c.inviteExpiresAt <= now || c.members.length >= max || c.members.some((m) => m.userId === member.userId)) return null;
      c.members.push({ ...member });
      return deep(c);
    },
    async findByInvite(inviteHash, now) { return deep([...circles.values()].find((c) => c.inviteHash === inviteHash && c.inviteExpiresAt > now)); },
    async listWaiting(userId) { return [...circles.values()].filter((c) => c.pending.some((p) => p.userId === userId)).map(deep); },
    /** Puts someone on a cluster's waiting list, once. */
    async ask({ inviteHash, now, max, person }) {
      const c = [...circles.values()].find((x) => x.inviteHash === inviteHash && x.kind === 'cluster');
      if (!c || c.inviteExpiresAt <= now || c.pending.length >= max || [...c.pending, ...c.members].some((p) => p.userId === person.userId)) return null;
      c.pending.push({ ...person });
      return deep(c);
    },
    /** Moves someone from waiting to member, only if they are still waiting and there is room. */
    async approve(id, { max, member }) {
      const c = circles.get(id);
      if (!c?.pending.some((p) => p.userId === member.userId) || c.members.length >= max) return null;
      c.pending = c.pending.filter((p) => p.userId !== member.userId);
      c.members.push({ ...member });
      return deep(c);
    },
    async dropWaiting(id, userId) {
      const c = circles.get(id);
      const had = c?.pending.some((p) => p.userId === userId) ?? false;
      if (had) c.pending = c.pending.filter((p) => p.userId !== userId);
      return had;
    },
    async setLeader(id, userId, on, max) {
      const c = circles.get(id);
      const others = c.leaders.filter((l) => l !== userId);
      if (on && (others.length >= max || !c.members.some((m) => m.userId === userId))) return false;
      c.leaders = on ? [...others, userId] : others;
      return true;
    },
    /** A leader, or else the next person to have joined, takes over from an owner who leaves. An empty circle is deleted. */
    async removeMember(id, userId) {
      const c = circles.get(id);
      if (!c) return;
      c.members = c.members.filter((m) => m.userId !== userId);
      c.leaders = c.leaders.filter((l) => l !== userId);
      if (!c.members.length) circles.delete(id);
      else if (c.ownerId === userId) {
        const next = c.leaders[0] ?? c.members[0].userId;
        Object.assign(c, { ownerId: next, leaders: c.leaders.filter((l) => l !== next), inviteHash: null });
      }
    },
    async checkIn(userId, at) {
      for (const c of circles.values()) for (const m of c.members) if (m.userId === userId) m.checkedInAt = at;
    },
  };

  const live = (userId) => [...alerts.values()].find((a) => a.userId === userId && a.active);
  const alertRepo = {
    /** Returns { created } with the new alert, or null when one is already live. */
    async createIfNone(data) {
      if (live(data.userId)) return { created: null };
      const a = { id: newId(), active: true, responses: [], texted: null, emailed: 0, endedAt: null, position: null, isTestData: false, ...structuredClone(data) };
      alerts.set(a.id, a);
      return { created: deep(a) };
    },
    async findById(id) { return deep(alerts.get(id)); },
    async findActive(userId, since) { const a = live(userId); return a && a.createdAt > since ? deep(a) : null; },
    async listActive(circleIds, since) {
      return [...alerts.values()].filter((a) => a.active && a.createdAt > since && a.circleIds.some((id) => circleIds.includes(id)))
        .sort(newest('createdAt')).map(deep);
    },
    async setPosition(userId, position) { const a = live(userId); if (a) a.position = position; return Boolean(a); },
    async setTexted(id, texted, emailed = 0) { const a = alerts.get(id); Object.assign(a, { texted, emailed }); return deep(a); },
    async end(userId, now) {
      const a = live(userId);
      if (!a) return null;
      Object.assign(a, { active: false, endedAt: now, position: null });
      return deep(a);
    },
    async endStale(userId, since) { const a = live(userId); if (a && a.createdAt <= since) Object.assign(a, { active: false, position: null }); },
    async respond(id, response) {
      const a = alerts.get(id);
      if (!a?.active) return false;
      a.responses = [...a.responses.filter((r) => r.userId !== response.userId), response];
      return true;
    },
  };

  const auditModel = {
    async create(doc) { audits.push({ ...doc, id: newId(), at: doc.at ?? new Date() }); return doc; },
    entries: audits,
    async list({ action, actorRole, from, to, limit = 50, cursor = null } = {}) {
      let items = audits.filter((e) => (!action || e.action === action) && (!actorRole || e.actorRole === actorRole)
        && (!from || e.at >= from) && (!to || e.at <= to));
      items.sort((a, b) => (b.at - a.at) || (a.id < b.id ? 1 : -1));
      if (cursor) {
        const [ms, id] = cursor.split('.');
        items = items.filter((e) => e.at.getTime() < Number(ms) || (e.at.getTime() === Number(ms) && e.id < id));
      }
      const page = items.slice(0, limit);
      const last = page[page.length - 1];
      return { items: page.map((e) => ({ ...e })), nextCursor: items.length > limit ? `${last.at.getTime()}.${last.id}` : null };
    },
  };

  return { userRepo, otpRepo, sessionRepo, profileRepo, requestRepo, circleRepo, alertRepo, complaintRepo, counterRepo, auditModel, _stores: { users, otps, sessions, profiles, requests, circles, alerts, complaints, counters } };
}
