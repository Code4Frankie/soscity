import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { OtpChallenge } from '../models/OtpChallenge.js';
import { Session } from '../models/Session.js';
import { AuditLog } from '../models/AuditLog.js';
import { ProviderProfile } from '../models/ProviderProfile.js';
import { ServiceRequest } from '../models/ServiceRequest.js';
import { Circle } from '../models/Circle.js';
import { Complaint } from '../models/Complaint.js';
import { Counter } from '../models/Counter.js';
import { CircleAlert } from '../models/CircleAlert.js';

// server.js turns on mongoose's sanitizeFilter, which blocks any $operator in a filter unless we vouch for it.
// Only wrap operators written here in code. Never pass anything from a request straight into op().
const op = (condition) => mongoose.trusted(condition);
const isId = (id) => /^[a-f0-9]{24}$/i.test(String(id));

const plain = (doc) => {
  if (!doc) return null;
  const o = doc.toObject ? doc.toObject() : doc;
  const { _id, __v, ...rest } = o;
  return { id: String(_id), ...rest };
};

export function createMongoRepos() {
  const userRepo = {
    async findById(id) {
      if (!/^[a-f0-9]{24}$/i.test(String(id))) return null;
      return plain(await User.findById(id).lean());
    },
    async findByPhone(phone) { return plain(await User.findOne({ phone: String(phone) }).lean()); },
    async findByEmail(email) { return plain(await User.findOne({ email: String(email) }).lean()); },
    async create(data) {
      try {
        return plain(await User.create(data));
      } catch (err) {
        if (err?.code === 11000) throw Object.assign(new Error('duplicate'), { code: 'DUPLICATE' });
        throw err;
      }
    },
    async registerFailedLogin(id, { max, lockMs, now }) {
      const u = await User.findByIdAndUpdate(id, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' }).lean();
      if (u.failedLogins >= max) {
        const lockedUntil = new Date(now.getTime() + lockMs);
        await User.updateOne({ _id: id }, { $set: { failedLogins: 0, lockedUntil } });
        return { locked: true, lockedUntil };
      }
      return { locked: false, lockedUntil: null };
    },
    async resetLoginFailures(id) {
      await User.updateOne({ _id: id }, { $set: { failedLogins: 0, lockedUntil: null } });
    },
    /** Only for accounts with no checked number. */
    async setContactPhone(id, contactPhone) {
      return (await User.updateOne({ _id: id, phone: op({ $exists: false }) }, { $set: { contactPhone } })).matchedCount === 1;
    },
    async setPassword(id, passwordHash, { mustChangePassword = false } = {}) {
      return plain(await User.findByIdAndUpdate(
        id,
        { $set: { passwordHash, mustChangePassword, failedLogins: 0, lockedUntil: null }, $inc: { tokenVersion: 1 } },
        { returnDocument: 'after' },
      ).lean());
    },
  };

  const otpRepo = {
    async create(data) { return plain(await OtpChallenge.create({ ...data, purgeAt: new Date(data.expiresAt.getTime() + 2 * 3600_000) })); },
    async latestCreatedAt(phoneHash) {
      const c = await OtpChallenge.findOne({ phoneHash: String(phoneHash) }).sort({ createdAt: -1 }).lean();
      return c ? c.createdAt : null;
    },
    async countSince(phoneHash, since) { return OtpChallenge.countDocuments({ phoneHash: String(phoneHash), createdAt: op({ $gte: since }) }); },
    async findActive(phoneHash, purpose, now) {
      return plain(await OtpChallenge.findOne({
        phoneHash: String(phoneHash), purpose: String(purpose), consumedAt: null, expiresAt: op({ $gt: now }),
      }).sort({ createdAt: -1 }).lean());
    },
    async incrementAttempts(id) {
      return (await OtpChallenge.findByIdAndUpdate(id, { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean()).attempts;
    },
    async consume(id) {
      return (await OtpChallenge.updateOne({ _id: id, consumedAt: null }, { $set: { consumedAt: new Date() } })).modifiedCount === 1;
    },
  };

  const sessionRepo = {
    async create(data) { return plain(await Session.create(data)); },
    async findByHash(tokenHash) { return plain(await Session.findOne({ tokenHash: String(tokenHash) }).lean()); },
    async revoke(id) {
      return (await Session.updateOne({ _id: id, revokedAt: null }, { $set: { revokedAt: new Date() } })).modifiedCount === 1;
    },
    async setReplacedBy(id, replacedBy) { await Session.updateOne({ _id: id }, { $set: { replacedBy } }); },
    async revokeAllForUser(userId) {
      await Session.updateMany({ userId: String(userId), revokedAt: null }, { $set: { revokedAt: new Date() } });
    },
  };

  const profileRepo = {
    async findByUserId(userId) { return plain(await ProviderProfile.findOne({ userId: String(userId) }).lean()); },
    async upsertForUser(userId, data) {
      return plain(await ProviderProfile.findOneAndUpdate(
        { userId: String(userId) },
        { $set: data, $setOnInsert: { userId: String(userId) } },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
      ).lean());
    },
    async setStatus(id, status, patch = {}) {
      return plain(await ProviderProfile.findByIdAndUpdate(id, { $set: { ...patch, status } }, { returnDocument: 'after' }).lean());
    },
    async findById(id) {
      if (!/^[a-f0-9]{24}$/i.test(String(id))) return null;
      return plain(await ProviderProfile.findById(id).lean());
    },
    async setStatusIf(id, from, status, patch = {}) {
      return plain(await ProviderProfile.findOneAndUpdate(
        { _id: id, status: op({ $in: from }) }, { $set: { ...patch, status } }, { returnDocument: 'after' },
      ).lean());
    },
    async list({ status = 'all', kind = 'provider', limit = 20, cursor = null } = {}) {
      // Profiles saved before v1.8 have no kind: they are all providers.
      const filter = { kind: kind === 'listing' ? 'listing' : op({ $ne: 'listing' }) };
      if (status !== 'all') filter.status = String(status);
      if (cursor) {
        const [ms, id] = cursor.split('.');
        const t = new Date(Number(ms));
        filter.$or = [{ updatedAt: op({ $lt: t }) }, { updatedAt: t, _id: op({ $lt: id }) }];
      }
      const rows = await ProviderProfile.find(filter).sort({ updatedAt: -1, _id: -1 }).limit(limit + 1).lean();
      const page = rows.slice(0, limit).map(plain);
      const last = page[page.length - 1];
      return { items: page, nextCursor: rows.length > limit ? `${last.updatedAt.getTime()}.${last.id}` : null };
    },
  };

  /** Verified entries that match every given filter, in a steady order (oldest first) so paging never skips. */
  profileRepo.search = async ({ category, city, area, open, allDay = false, limit = 20, cursor = null }) => {
    const filter = { status: 'verified' };
    const and = [];
    if (category) filter.categories = String(category);
    if (city) {
      filter.coverage = op({ $elemMatch: {
        city: String(city), ...(area && { $or: [{ citywide: true }, { areas: String(area) }] }),
      } });
    }
    if (allDay) filter['availability.is24Hours'] = true;
    if (open) {
      and.push({ $or: [
        { 'availability.is24Hours': true },
        { 'availability.hours': op({ $elemMatch: { day: open.day, open: { $lte: open.time }, close: { $gt: open.time } } }) },
      ] });
    }
    if (and.length) filter.$and = and;
    if (cursor) filter._id = op({ $gt: String(cursor) });
    const rows = await ProviderProfile.find(filter).sort({ _id: 1 }).limit(limit + 1).lean();
    const items = rows.slice(0, limit).map(plain);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  };

  const requestRepo = {
    async create(data) { return plain(await ServiceRequest.create(data)); },
    async findById(id) { return isId(id) ? plain(await ServiceRequest.findById(id).lean()) : null; },
    async findByTokenHash(tokenHash) { return plain(await ServiceRequest.findOne({ tokenHash: String(tokenHash) }).lean()); },
    async countOpenByPhone(phone, since) {
      return ServiceRequest.countDocuments({ phone: String(phone), status: 'open', createdAt: op({ $gt: since }) });
    },
    /** Open requests one provider may take: the right service and place, not turned down before, and not sent to someone else. */
    async listOpenFor({ profileId, categories, coverage, since, limit = 50 }) {
      if (!categories.length || !coverage.length) return [];
      const rows = await ServiceRequest.find({
        status: 'open',
        createdAt: op({ $gt: since }),
        category: op({ $in: categories }),
        releasedBy: op({ $ne: String(profileId) }),
        targetProfileId: op({ $in: [null, String(profileId)] }),
        $or: coverage.map((c) => ({ city: c.city, ...(!c.citywide && { area: op({ $in: [...c.areas] }) }) })),
      }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
      return rows.map(plain);
    },
    async listByProvider(profileId, limit = 50) {
      return (await ServiceRequest.find({ profileId: String(profileId) }).sort({ acceptedAt: -1, _id: -1 }).limit(limit).lean()).map(plain);
    },
    async listByCustomer(customerId, limit = 20) {
      return (await ServiceRequest.find({ customerId: String(customerId) }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean()).map(plain);
    },
    /** One atomic step: only one provider can win a request, and only while it is still open to them. */
    async accept(id, { profileId, since, now }) {
      if (!isId(id)) return null;
      return plain(await ServiceRequest.findOneAndUpdate({
        _id: id, status: 'open', createdAt: op({ $gt: since }),
        releasedBy: op({ $ne: String(profileId) }),
        targetProfileId: op({ $in: [null, String(profileId)] }),
      }, { $set: { status: 'accepted', profileId: String(profileId), acceptedAt: now } }, { returnDocument: 'after' }).lean());
    },
    /** Moves a request only if it is in one of `from` (and, when given, held by that provider). Returns null otherwise. */
    async move(id, { from, profileId, set, releasedBy }) {
      if (!isId(id)) return null;
      return plain(await ServiceRequest.findOneAndUpdate(
        { _id: id, status: op({ $in: from }), ...(profileId && { profileId: String(profileId) }) },
        { $set: set, ...(releasedBy && { $addToSet: { releasedBy: String(releasedBy) } }) },
        { returnDocument: 'after' },
      ).lean());
    },
  };

  requestRepo.addAlerted = async (id, n) => { await ServiceRequest.updateOne({ _id: id }, { $inc: { alerted: n } }); };

  const complaintRepo = {
    async create(data) { return plain(await Complaint.create(data)); },
    async list({ status = 'open', limit = 20, cursor = null } = {}) {
      const filter = { status: String(status), ...(cursor && { _id: op({ $lt: String(cursor) }) }) };
      const rows = await Complaint.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
      const items = rows.slice(0, limit).map(plain);
      return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
    },
    async resolve(id, patch) {
      return plain(await Complaint.findOneAndUpdate({ _id: id, status: 'open' }, { $set: { ...patch, status: 'resolved' } }, { returnDocument: 'after' }).lean());
    },
  };

  const counterRepo = {
    /** Adds one, unless that would pass the limit. Returns false when the limit is reached. */
    async take(key, limit, purgeAt) {
      const add = () => Counter.updateOne({ key: String(key), count: op({ $lt: limit }) }, { $inc: { count: 1 }, $setOnInsert: { purgeAt } }, { upsert: true });
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await add();
          return true;
        } catch (err) {
          // The key exists: either it is at the limit, or someone made it a moment ago. One more try tells them apart.
          if (err?.code !== 11000) throw err;
        }
      }
      return false;
    },
  };

  const circleRepo = {
    async create(data) { return plain(await Circle.create(data)); },
    async findById(id) { return isId(id) ? plain(await Circle.findById(id).lean()) : null; },
    async listForUser(userId) { return (await Circle.find({ 'members.userId': String(userId) }).sort({ _id: 1 }).lean()).map(plain); },
    async setInvite(id, inviteHash, inviteExpiresAt) { await Circle.updateOne({ _id: id }, { $set: { inviteHash, inviteExpiresAt } }); },
    /** Adds someone only if the invite is live, there is room, and they are not already in. One atomic step. */
    async join({ inviteHash, now, max, member }) {
      return plain(await Circle.findOneAndUpdate({
        inviteHash: String(inviteHash), inviteExpiresAt: op({ $gt: now }), kind: op({ $ne: 'cluster' }),
        'members.userId': op({ $ne: String(member.userId) }), [`members.${max - 1}`]: op({ $exists: false }),
      }, { $push: { members: member } }, { returnDocument: 'after' }).lean());
    },
    async findByInvite(inviteHash, now) {
      return plain(await Circle.findOne({ inviteHash: String(inviteHash), inviteExpiresAt: op({ $gt: now }) }).lean());
    },
    async listWaiting(userId) { return (await Circle.find({ 'pending.userId': String(userId) }).sort({ _id: 1 }).lean()).map(plain); },
    /** Puts someone on a cluster's waiting list, once. One atomic step. */
    async ask({ inviteHash, now, max, person }) {
      return plain(await Circle.findOneAndUpdate({
        inviteHash: String(inviteHash), inviteExpiresAt: op({ $gt: now }), kind: 'cluster',
        'members.userId': op({ $ne: String(person.userId) }), 'pending.userId': op({ $ne: String(person.userId) }),
        [`pending.${max - 1}`]: op({ $exists: false }),
      }, { $push: { pending: person } }, { returnDocument: 'after' }).lean());
    },
    /** Moves someone from waiting to member, only if they are still waiting and there is room. One atomic step. */
    async approve(id, { max, member }) {
      return plain(await Circle.findOneAndUpdate({
        _id: id, 'pending.userId': String(member.userId), [`members.${max - 1}`]: op({ $exists: false }),
      }, { $pull: { pending: { userId: String(member.userId) } }, $push: { members: member } }, { returnDocument: 'after' }).lean());
    },
    async dropWaiting(id, userId) {
      return (await Circle.updateOne({ _id: id, 'pending.userId': String(userId) }, { $pull: { pending: { userId: String(userId) } } })).matchedCount === 1;
    },
    async setLeader(id, userId, on, max) {
      const who = String(userId);
      if (!on) return (await Circle.updateOne({ _id: id }, { $pull: { leaders: who } })).matchedCount === 1;
      if (await Circle.exists({ _id: id, leaders: who })) return true;
      return (await Circle.updateOne({ _id: id, 'members.userId': who, leaders: op({ $ne: who }), [`leaders.${max - 1}`]: op({ $exists: false }) },
        { $push: { leaders: who } })).matchedCount === 1;
    },
    /** A leader, or else the next person to have joined, takes over from an owner who leaves. An empty circle is deleted. */
    async removeMember(id, userId) {
      const c = await Circle.findByIdAndUpdate(id, { $pull: { members: { userId: String(userId) }, leaders: String(userId) } }, { returnDocument: 'after' }).lean();
      if (!c) return;
      if (!c.members.length) await Circle.deleteOne({ _id: id, members: op({ $size: 0 }) });
      else if (c.ownerId === userId) {
        const next = c.leaders?.[0] ?? c.members[0].userId;
        await Circle.updateOne({ _id: id, ownerId: String(userId) }, { $set: { ownerId: next, inviteHash: null }, $pull: { leaders: next } });
      }
    },
    async checkIn(userId, at) {
      await Circle.updateMany({ 'members.userId': String(userId) }, { $set: { 'members.$[m].checkedInAt': at } },
        { arrayFilters: [{ 'm.userId': String(userId) }] });
    },
  };

  const alertRepo = {
    /** Returns { created } with the new alert, or null when one is already live (a unique index decides). */
    async createIfNone(data) {
      try {
        return { created: plain(await CircleAlert.create(data)) };
      } catch (err) {
        if (err?.code === 11000) return { created: null };
        throw err;
      }
    },
    async findById(id) { return isId(id) ? plain(await CircleAlert.findById(id).lean()) : null; },
    async findActive(userId, since) {
      return plain(await CircleAlert.findOne({ userId: String(userId), active: true, createdAt: op({ $gt: since }) }).lean());
    },
    async listActive(circleIds, since) {
      const rows = await CircleAlert.find({ active: true, createdAt: op({ $gt: since }), circleIds: op({ $in: circleIds }) })
        .sort({ createdAt: -1, _id: -1 }).lean();
      return rows.map(plain);
    },
    async setPosition(userId, position) {
      return (await CircleAlert.updateOne({ userId: String(userId), active: true }, { $set: { position } })).matchedCount === 1;
    },
    async setTexted(id, texted, emailed = 0) {
      return plain(await CircleAlert.findByIdAndUpdate(id, { $set: { texted, emailed } }, { returnDocument: 'after' }).lean());
    },
    async end(userId, now) {
      return plain(await CircleAlert.findOneAndUpdate({ userId: String(userId), active: true },
        { $set: { active: false, endedAt: now, position: null } }, { returnDocument: 'after' }).lean());
    },
    async endStale(userId, since) {
      await CircleAlert.updateMany({ userId: String(userId), active: true, createdAt: op({ $lte: since }) }, { $set: { active: false, position: null } });
    },
    async respond(id, response) {
      const changed = await CircleAlert.updateOne({ _id: id, active: true, 'responses.userId': String(response.userId) }, { $set: { 'responses.$': response } });
      if (changed.matchedCount) return true;
      return (await CircleAlert.updateOne({ _id: id, active: true, 'responses.userId': op({ $ne: String(response.userId) }) },
        { $push: { responses: response } })).matchedCount === 1;
    },
  };

  const auditModel = {
    create: (doc) => AuditLog.create(doc),
    async list({ action, actorRole, from, to, limit = 50, cursor = null } = {}) {
      const filter = {};
      if (action) filter.action = String(action);
      if (actorRole) filter.actorRole = String(actorRole);
      if (from || to) filter.at = op({ ...(from && { $gte: from }), ...(to && { $lte: to }) });
      if (cursor) {
        const [ms, id] = cursor.split('.');
        const t = new Date(Number(ms));
        filter.$and = [{ $or: [{ at: op({ $lt: t }) }, { at: t, _id: op({ $lt: id }) }] }];
      }
      const rows = await AuditLog.find(filter).sort({ at: -1, _id: -1 }).limit(limit + 1).lean();
      const page = rows.slice(0, limit).map(plain);
      const last = page[page.length - 1];
      return { items: page, nextCursor: rows.length > limit ? `${last.at.getTime()}.${last.id}` : null };
    },
  };

  return { userRepo, otpRepo, sessionRepo, profileRepo, requestRepo, circleRepo, alertRepo, complaintRepo, counterRepo, auditModel };
}
