import { AppError, notFound } from '../utils/errors.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { SENDING_MS } from '../config/messages.js';
import {
  ALERT_ACTIVE_MS, ALERT_KEEP_MS, CLUSTER_INVITE_MS, INVITE_MS, MAX_CIRCLES, MAX_CLUSTERS, MAX_CLUSTER_MEMBERS, MAX_LEADERS, MAX_MEMBERS, MAX_WAITING,
} from '../config/circles.js';

const noAlert = () => new AppError(409, 'NO_ALERT', 'That alert has already ended.');
const badInvite = () => new AppError(400, 'INVITE_INVALID',
  'This invite cannot be used. It may have expired, or the circle is full. Ask for a new link.');
const tooMany = (cluster) => new AppError(409, 'TOO_MANY_CIRCLES', `You can be in up to ${cluster ? `${MAX_CLUSTERS} clusters` : `${MAX_CIRCLES} circles`}.`);
const notLeader = () => new AppError(409, 'NOT_LEADER', 'Only a leader of this cluster can do that.');
const isCluster = (c) => c.kind === 'cluster';
const leads = (c, userId) => c.ownerId === userId || (c.leaders ?? []).includes(userId);

/**
 * BangaSOS: private groups, and one button that alerts everyone in them.
 * A circle is up to 12 people who trust each other. A cluster is a street, estate, school or workplace: a leader approves
 * everyone who joins, members see only the leaders' numbers, and every member sees where someone is while their alert is live.
 */
export function createCircleService({
  circleRepo, alertRepo, userRepo, audit, notifications, textsOn = false, emailOn = false, markTestData = false, clock = () => new Date(),
}) {
  const activeSince = () => new Date(clock().getTime() - ALERT_ACTIVE_MS);
  const log = (user, ctx, action, targetType, targetRef, meta) => audit({
    ctx, actorRole: 'customer', actorRef: user.id, action, targetType, targetRef, meta,
  });
  const has = (circle, userId) => circle.members.some((m) => m.userId === userId);

  async function mine(id, user) {
    const circle = await circleRepo.findById(id);
    if (!circle || !has(circle, user.id)) throw notFound(); // someone else's circle looks like no circle
    return circle;
  }

  /** Counts places someone has asked for too, so asking everywhere at once does not get past the limit. */
  async function roomFor(user, cluster) {
    const groups = [...await circleRepo.listForUser(user.id), ...(cluster ? await circleRepo.listWaiting(user.id) : [])];
    if (groups.filter((c) => isCluster(c) === cluster).length >= (cluster ? MAX_CLUSTERS : MAX_CIRCLES)) throw tooMany(cluster);
  }
  /** A cluster leader has to be able to call people, to check who they are. */
  async function needsPhone(user) {
    const me = await userRepo.findById(user.id);
    if (!me?.phone && !me?.contactPhone) throw new AppError(409, 'PHONE_NEEDED', 'Add your mobile number first, so a leader can call you.');
  }
  async function asLeader(id, user) {
    const circle = await mine(id, user);
    if (!isCluster(circle) || !leads(circle, user.id)) throw notLeader();
    return circle;
  }

  /** Circles the alert went to that both people are still in. Leaving or being removed ends access at once. */
  const shared = (alert, circles) => circles.filter((c) => alert.circleIds.includes(c.id) && has(c, alert.userId));

  async function overview(user) {
    const circles = await circleRepo.listForUser(user.id);
    // Only the numbers this person may see are looked up.
    const sees = (c, id) => !isCluster(c) || id === user.id || leads(c, user.id) || leads(c, id);
    const own = await alertRepo.findActive(user.id, activeSince());
    const others = (await alertRepo.listActive(circles.map((c) => c.id), activeSince()))
      .filter((a) => a.userId !== user.id && shared(a, circles).length);
    const ids = [...new Set([
      user.id, ...others.map((a) => a.userId),
      ...circles.flatMap((c) => c.members.map((m) => m.userId).filter((id) => sees(c, id))),
      ...circles.filter((c) => isCluster(c) && leads(c, user.id)).flatMap((c) => c.pending.map((p) => p.userId)),
    ])];
    const people = Object.fromEntries((await Promise.all(ids.map((id) => userRepo.findById(id)))).filter(Boolean).map((u) => [u.id, u]));
    const reach = (id) => ({ phone: people[id]?.phone ?? people[id]?.contactPhone ?? null, phoneChecked: Boolean(people[id]?.phone) });
    const nameOf = (id, alert) => (shared(alert, circles)[0] ?? circles.find((c) => has(c, id)))?.members.find((m) => m.userId === id)?.name;

    const alertView = (a) => ({
      id: a.id, createdAt: a.createdAt, note: a.note, position: a.position ?? null,
      // names only for people the viewer shares a circle with
      responses: a.responses.map((r) => ({ name: nameOf(r.userId, a), response: r.response, at: r.at, isYou: r.userId === user.id })).filter((r) => r.name),
    });
    /** What happened with the texts, so the page never claims more than was sent. */
    const texts = (a) => {
      if (!textsOn && !emailOn) return { state: 'off', texted: 0, emailed: 0 };
      const waiting = a.texted == null && clock() - a.createdAt < SENDING_MS;
      return { state: waiting ? 'sending' : 'done', texted: a.texted ?? 0, emailed: a.emailed ?? 0 };
    };
    return {
      textsOn,
      emailOn,
      you: reach(user.id),
      waiting: (await circleRepo.listWaiting(user.id)).map((c) => ({ id: c.id, name: c.name })),
      circles: circles.map((c) => ({
        id: c.id, name: c.name, kind: c.kind ?? 'circle', isOwner: c.ownerId === user.id, isLeader: leads(c, user.id),
        members: c.members.map((m) => ({
          id: m.userId, name: m.name, ...(sees(c, m.userId) ? reach(m.userId) : { phone: null, phoneChecked: false }),
          isYou: m.userId === user.id, isLeader: leads(c, m.userId), checkedInAt: m.checkedInAt ?? null,
        })),
        ...(isCluster(c) && leads(c, user.id) && {
          pending: c.pending.map((p) => ({ id: p.userId, name: p.name, askedAt: p.askedAt, ...reach(p.userId) })),
        }),
      })),
      myAlert: own ? { ...alertView(own), texts: texts(own) } : null,
      alerts: others.map((a) => ({
        ...alertView(a), name: nameOf(a.userId, a), ...reach(a.userId),
        from: shared(a, circles).map((c) => c.name), trusted: shared(a, circles).some((c) => !isCluster(c)),
      })),
    };
  }

  return {
    overview,

    async create({ user, input, ctx }) {
      const cluster = input.kind === 'cluster';
      await roomFor(user, cluster);
      if (cluster) await needsPhone(user);
      const circle = await circleRepo.create({
        name: input.name, kind: input.kind, ownerId: user.id, createdAt: clock(), isTestData: markTestData,
        members: [{ userId: user.id, name: input.yourName, joinedAt: clock(), checkedInAt: null }],
      });
      await log(user, ctx, 'circle.created', 'circle', circle.id, { cluster });
      return overview(user);
    },

    /** Making a new link switches the old one off. */
    async invite({ id, user, ctx }) {
      const circle = await mine(id, user);
      if (isCluster(circle) ? !leads(circle, user.id) : circle.ownerId !== user.id) throw new AppError(409, 'NOT_OWNER', 'Only the person who runs this circle can invite people.');
      const code = randomToken();
      const expiresAt = new Date(clock().getTime() + (isCluster(circle) ? CLUSTER_INVITE_MS : INVITE_MS));
      await circleRepo.setInvite(id, sha256(code), expiresAt);
      await log(user, ctx, 'circle.invite_made', 'circle', id);
      return { code, expiresAt };
    },

    /** What an invite is for, so people know who will see their location before they say yes. */
    async preview({ code }) {
      const circle = await circleRepo.findByInvite(sha256(code), clock());
      if (!circle) throw badInvite();
      return { name: circle.name, kind: circle.kind ?? 'circle' };
    },

    /** Joins a circle at once. For a cluster it only asks: a leader decides, and until then they see nothing. */
    async join({ user, input, ctx }) {
      const target = await circleRepo.findByInvite(sha256(input.code), clock());
      if (!target) throw badInvite();
      await roomFor(user, isCluster(target));
      if (isCluster(target)) {
        await needsPhone(user);
        const asked = await circleRepo.ask({
          inviteHash: sha256(input.code), now: clock(), max: MAX_WAITING, person: { userId: user.id, name: input.yourName, askedAt: clock() },
        });
        if (!asked) throw badInvite();
        await log(user, ctx, 'circle.asked', 'circle', asked.id, { waiting: asked.pending.length });
        notifications.joinAsked(asked);
        return overview(user);
      }
      const joined = await circleRepo.join({
        inviteHash: sha256(input.code), now: clock(), max: MAX_MEMBERS,
        member: { userId: user.id, name: input.yourName, joinedAt: clock(), checkedInAt: null },
      });
      if (!joined) throw badInvite();
      await log(user, ctx, 'circle.joined', 'circle', joined.id, { members: joined.members.length });
      return overview(user);
    },

    async approve({ id, memberId, user, ctx }) {
      const circle = await asLeader(id, user);
      const person = circle.pending.find((p) => p.userId === memberId);
      const joined = person && await circleRepo.approve(id, {
        max: MAX_CLUSTER_MEMBERS, member: { userId: memberId, name: person.name, joinedAt: clock(), checkedInAt: null },
      });
      if (!joined) throw new AppError(409, 'CANNOT_APPROVE', 'That person is no longer waiting, or the cluster is full.');
      await log(user, ctx, 'circle.approved', 'circle', id, { members: joined.members.length });
      notifications.joinApproved(joined, memberId);
      return overview(user);
    },

    /** The person is not told, so a stranger who was turned away learns nothing. */
    async decline({ id, memberId, user, ctx }) {
      await asLeader(id, user);
      if (await circleRepo.dropWaiting(id, memberId)) await log(user, ctx, 'circle.declined', 'circle', id);
      return overview(user);
    },

    async setLeader({ id, memberId, leader, user, ctx }) {
      const circle = await mine(id, user);
      if (!isCluster(circle) || circle.ownerId !== user.id || memberId === user.id || !has(circle, memberId)
        || !(await circleRepo.setLeader(id, memberId, leader, MAX_LEADERS - 1))) {
        throw new AppError(409, 'CANNOT_CHANGE_LEADER', `Only the person who runs the cluster can choose leaders, up to ${MAX_LEADERS} including them.`);
      }
      await log(user, ctx, 'circle.leader_changed', 'circle', id, { leader });
      return overview(user);
    },

    async leave({ id, user, ctx }) {
      if (await circleRepo.dropWaiting(id, user.id)) return overview(user); // changed their mind before being approved
      await mine(id, user);
      await circleRepo.removeMember(id, user.id);
      await log(user, ctx, 'circle.left', 'circle', id);
      return overview(user);
    },

    async remove({ id, memberId, user, ctx }) {
      const circle = await mine(id, user);
      // Leaders can remove ordinary members. Only the owner can remove a leader.
      const may = circle.ownerId === user.id || (isCluster(circle) && leads(circle, user.id) && !leads(circle, memberId));
      if (!may || memberId === user.id || !has(circle, memberId)) {
        throw new AppError(409, 'CANNOT_REMOVE', 'You cannot remove that person. Only the people who run this group can remove others.');
      }
      await circleRepo.removeMember(id, memberId);
      await log(user, ctx, 'circle.member_removed', 'circle', id);
      return overview(user);
    },

    async checkIn({ user }) {
      await circleRepo.checkIn(user.id, clock());
      return overview(user);
    },

    /** Pressing twice is safe: the second press returns the alert that is already live. */
    async raise({ user, input, ctx }) {
      const circles = (await circleRepo.listForUser(user.id)).filter((c) => c.members.length > 1);
      if (!circles.length) {
        throw new AppError(409, 'NO_CIRCLE', 'There is nobody in your circles or clusters yet, so nobody would see this. If you are in danger, call 112 now.');
      }
      const now = clock();
      await alertRepo.endStale(user.id, activeSince());
      const { created } = await alertRepo.createIfNone({
        userId: user.id, circleIds: circles.map((c) => c.id), note: input.note, createdAt: now,
        position: input.position ? { ...input.position, at: now } : null,
        purgeAt: new Date(now.getTime() + ALERT_KEEP_MS), isTestData: markTestData,
      });
      if (created) await log(user, ctx, 'circle.alert_raised', 'circle_alert', created.id, { circles: circles.length });
      if (created) notifications.alertRaised(created, circles);
      return overview(user);
    },

    async move({ user, position }) {
      if (!(await alertRepo.setPosition(user.id, { ...position, at: clock() }))) throw noAlert();
      return { status: 'ok' };
    },

    async safe({ user, ctx }) {
      const ended = await alertRepo.end(user.id, clock());
      if (!ended) throw noAlert();
      await circleRepo.checkIn(user.id, clock());
      await log(user, ctx, 'circle.alert_ended', 'circle_alert', ended.id);
      notifications.alertEnded(ended, await circleRepo.listForUser(user.id));
      return overview(user);
    },

    async respond({ id, user, response, ctx }) {
      const alert = await alertRepo.findById(id);
      const circles = await circleRepo.listForUser(user.id);
      if (!alert || alert.userId === user.id || !shared(alert, circles).length) throw notFound();
      if (!(await alertRepo.respond(id, { userId: user.id, response, at: clock() }))) throw noAlert();
      await log(user, ctx, 'circle.alert_answered', 'circle_alert', id, { coming: response === 'coming' });
      return overview(user);
    },
  };
}
