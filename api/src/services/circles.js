import { AppError, notFound } from '../utils/errors.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { SENDING_MS } from '../config/messages.js';
import { ALERT_ACTIVE_MS, ALERT_KEEP_MS, INVITE_MS, MAX_CIRCLES, MAX_MEMBERS } from '../config/circles.js';

const noAlert = () => new AppError(409, 'NO_ALERT', 'That alert has already ended.');
const badInvite = () => new AppError(400, 'INVITE_INVALID',
  'This invite cannot be used. It may have expired, or the circle is full. Ask for a new link.');
const tooMany = () => new AppError(409, 'TOO_MANY_CIRCLES', `You can be in up to ${MAX_CIRCLES} circles.`);

/** BangaSOS: a private group of people who trust each other, and one button that alerts all of them. */
export function createCircleService({
  circleRepo, alertRepo, userRepo, audit, notifications, textsOn = false, markTestData = false, clock = () => new Date(),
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

  /** Circles the alert went to that both people are still in. Leaving or being removed ends access at once. */
  const shared = (alert, circles) => circles.filter((c) => alert.circleIds.includes(c.id) && has(c, alert.userId));

  async function overview(user) {
    const circles = await circleRepo.listForUser(user.id);
    const ids = [...new Set(circles.flatMap((c) => c.members.map((m) => m.userId)))];
    const phones = Object.fromEntries((await Promise.all(ids.map((id) => userRepo.findById(id)))).filter(Boolean).map((u) => [u.id, u.phone]));
    const own = await alertRepo.findActive(user.id, activeSince());
    const others = (await alertRepo.listActive(circles.map((c) => c.id), activeSince()))
      .filter((a) => a.userId !== user.id && shared(a, circles).length);
    const nameOf = (id, alert) => (shared(alert, circles)[0] ?? circles.find((c) => has(c, id)))?.members.find((m) => m.userId === id)?.name;

    const alertView = (a) => ({
      id: a.id, createdAt: a.createdAt, note: a.note, position: a.position ?? null,
      // names only for people the viewer shares a circle with
      responses: a.responses.map((r) => ({ name: nameOf(r.userId, a), response: r.response, at: r.at, isYou: r.userId === user.id })).filter((r) => r.name),
    });
    /** What happened with the texts, so the page never claims more than was sent. */
    const texts = (a) => {
      if (!textsOn) return { state: 'off', texted: 0 };
      const waiting = a.texted == null && clock() - a.createdAt < SENDING_MS;
      return { state: waiting ? 'sending' : 'done', texted: a.texted ?? 0 };
    };
    return {
      textsOn,
      circles: circles.map((c) => ({
        id: c.id, name: c.name, isOwner: c.ownerId === user.id,
        members: c.members.map((m) => ({
          id: m.userId, name: m.name, phone: phones[m.userId] ?? null, isYou: m.userId === user.id, checkedInAt: m.checkedInAt ?? null,
        })),
      })),
      myAlert: own ? { ...alertView(own), texts: texts(own) } : null,
      alerts: others.map((a) => ({ ...alertView(a), name: nameOf(a.userId, a), phone: phones[a.userId] ?? null })),
    };
  }

  return {
    overview,

    async create({ user, input, ctx }) {
      if ((await circleRepo.listForUser(user.id)).length >= MAX_CIRCLES) throw tooMany();
      const circle = await circleRepo.create({
        name: input.name, ownerId: user.id, createdAt: clock(), isTestData: markTestData,
        members: [{ userId: user.id, name: input.yourName, joinedAt: clock(), checkedInAt: null }],
      });
      await log(user, ctx, 'circle.created', 'circle', circle.id);
      return overview(user);
    },

    /** Making a new link switches the old one off. */
    async invite({ id, user, ctx }) {
      const circle = await mine(id, user);
      if (circle.ownerId !== user.id) throw new AppError(409, 'NOT_OWNER', 'Only the person who runs this circle can invite people.');
      const code = randomToken();
      const expiresAt = new Date(clock().getTime() + INVITE_MS);
      await circleRepo.setInvite(id, sha256(code), expiresAt);
      await log(user, ctx, 'circle.invite_made', 'circle', id);
      return { code, expiresAt };
    },

    async join({ user, input, ctx }) {
      if ((await circleRepo.listForUser(user.id)).length >= MAX_CIRCLES) throw tooMany();
      const joined = await circleRepo.join({
        inviteHash: sha256(input.code), now: clock(), max: MAX_MEMBERS,
        member: { userId: user.id, name: input.yourName, joinedAt: clock(), checkedInAt: null },
      });
      if (!joined) throw badInvite();
      await log(user, ctx, 'circle.joined', 'circle', joined.id, { members: joined.members.length });
      return overview(user);
    },

    async leave({ id, user, ctx }) {
      await mine(id, user);
      await circleRepo.removeMember(id, user.id);
      await log(user, ctx, 'circle.left', 'circle', id);
      return overview(user);
    },

    async remove({ id, memberId, user, ctx }) {
      const circle = await mine(id, user);
      if (circle.ownerId !== user.id || memberId === user.id || !has(circle, memberId)) {
        throw new AppError(409, 'CANNOT_REMOVE', 'You cannot remove that person. Only the person who runs the circle can remove others.');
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
        throw new AppError(409, 'NO_CIRCLE', 'There is nobody in your circle yet, so nobody would see this. If you are in danger, call 112 now.');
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
