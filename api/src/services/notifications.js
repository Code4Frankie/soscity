import { categories, cities } from '../config/taxonomy.js';
import { MAX_PROVIDERS_ALERTED, MAX_SOS_TEXTS } from '../config/messages.js';
import { isOpenAt, nigeriaNow } from '../utils/openHours.js';

const categoryName = (slug) => categories.find((c) => c.slug === slug)?.name ?? 'Help';
const areaName = (city, slug) => cities.find((c) => c.slug === city)?.areas.find((a) => a.slug === slug)?.name ?? city;

/**
 * Names people typed, made safe for a text: no links, and no letters that would make the SMS cost double.
 * Accents are dropped (Bọ́lá becomes Bola).
 */
export const plainName = (name, fallback) => (name ?? '').normalize('NFKD').replace(/[^A-Za-z0-9 '&-]/g, '')
  .replace(/\s+/g, ' ').trim().slice(0, 30).trim() || fallback;
const local = (phone) => phone.replace(/^\+234/, '0');

const REVIEW = {
  approve: ['Your profile is approved', 'your profile is approved and customers can now find you.'],
  reject: ['Your profile needs a change', 'your profile needs a change before we can approve it. Sign in to see what to fix.'],
  suspend: ['Your profile is suspended', 'your profile has been suspended. Sign in to see why.'],
  reinstate: ['Your profile is back in review', 'your profile is back in review. We will tell you when it is decided.'],
};

/** Every message the app sends, in one place. No text holds a place, a problem description or a tracking code. */
export function createNotifications({ messenger, userRepo, requestRepo, alertRepo, webUrl, staffEmail, clock = () => new Date() }) {
  const link = (page) => (webUrl ? ` ${webUrl}/${page}` : '');
  const account = async (profile) => (profile?.userId ? userRepo.findById(profile.userId) : null);

  const tellStaff = (kind, subject, page) => {
    if (staffEmail) messenger.later(kind, () => messenger.notify({ kind, address: staffEmail, subject, words: `${subject}.${link(page)}` }));
  };

  /** Who to reach for an alert, most important first: circles, then cluster leaders, then other members. */
  async function circlePeople(userId, circles) {
    const order = (c, m) => (c.kind !== 'cluster' ? 0 : c.ownerId === m.userId || c.leaders.includes(m.userId) ? 1 : 2);
    const members = circles.flatMap((c) => c.members.map((m) => ({ ...m, order: order(c, m) }))).sort((a, b) => a.order - b.order);
    const ids = [...new Set(members.map((m) => m.userId))].filter((id) => id !== userId);
    const people = (await Promise.all(ids.map((id) => userRepo.findById(id)))).filter((u) => u?.status === 'active');
    return {
      // Only numbers and addresses that were proved with a code. A typed number could be a stranger's.
      phones: people.map((u) => u.phone).filter(Boolean).slice(0, MAX_SOS_TEXTS),
      addresses: people.filter((u) => u.email && u.emailVerifiedAt).map((u) => u.email),
      name: plainName(members.find((m) => m.userId === userId)?.name, 'Someone in your circle'),
    };
  }

  /** Texts and emails side by side: one failing must not stop the other. */
  async function reachAll({ phones, addresses }, subject, words) {
    const [texted, emailed] = await Promise.allSettled([
      messenger.textsOn && phones.length ? messenger.urgent(phones, words) : 0,
      messenger.emailOn && addresses.length ? messenger.urgentEmail(addresses, subject, words) : 0,
    ]);
    if (texted.status === 'rejected') messenger.failed('sos', texted.reason);
    return { texted: texted.value ?? 0, emailed: emailed.value ?? 0 };
  }

  /** Wake people who are open or take call-outs. If nobody is, tell everyone rather than no one. */
  function whoToAlert(providers) {
    const now = nigeriaNow(clock());
    const awake = providers.filter((p) => isOpenAt(p.availability, now) || p.availability?.emergencyCallouts);
    const pool = awake.length ? awake : [...providers];
    for (let i = pool.length - 1; i > 0; i -= 1) { // fair turns when more than the limit cover one area
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, MAX_PROVIDERS_ALERTED);
  }

  function tellSafe(alert, circles) {
    if (!alert.texted && !alert.emailed) return;
    messenger.later('sos_ended', async () => {
      const people = await circlePeople(alert.userId, circles.filter((c) => alert.circleIds.includes(c.id)));
      await reachAll(people, `${people.name} is safe`, `SOSemergency: ${people.name} has ended their SOS alert and says they are safe.`);
    });
  }

  return {
    requestOpened(request, providers) {
      messenger.later('request_open', async () => {
        const words = `SOSemergency: new request: ${categoryName(request.category)} in ${areaName(request.city, request.area)}. Be first to accept:${link('inbox.html')}`;
        const told = await Promise.all(whoToAlert(providers).map(async (p) => {
          const owner = await account(p);
          if (owner?.status !== 'active' || !(await messenger.mayAlertProvider(p.id))) return false;
          return messenger.notify({ kind: 'request_open', phone: owner.phone, address: owner.email, subject: 'New help request', words });
        }));
        const count = told.filter(Boolean).length;
        if (count) await requestRepo.addAlerted(request.id, count);
      });
    },

    requestAccepted(request, profile) {
      messenger.later('request_accepted', () => messenger.notify({
        kind: 'request_accepted', phone: request.phone,
        words: `SOSemergency: ${plainName(profile.displayName, 'A provider')} accepted your request and has your number. Call them: ${local(profile.contactPhones[0])}`,
      }));
    },

    requestReleased(request, profile) {
      messenger.later('request_released', () => messenger.notify({
        kind: 'request_released', phone: request.phone,
        words: `SOSemergency: ${plainName(profile.displayName, 'The provider')} cannot come. Your request is open to other providers again. In danger, call 112.`,
      }));
    },

    profileReviewed(decision, profile) {
      const [subject, words] = REVIEW[decision];
      messenger.later('profile_reviewed', async () => {
        const owner = await account(profile);
        if (owner) await messenger.notify({ kind: 'profile_reviewed', phone: owner.phone, address: owner.email, subject, words: `SOSemergency: ${words}${link('provider.html')}` });
      });
    },
    profileSubmitted: () => tellStaff('profile_submitted', 'A provider profile is waiting for review', 'admin.html'),
    complaintReceived: () => tellStaff('complaint_received', 'A new complaint is waiting', 'complaints.html'),

    passwordReset(user) {
      if (user.email) {
        messenger.later('password_reset', () => messenger.notify({ kind: 'password_reset', address: user.email, subject: 'Your password was changed',
          words: 'SOSemergency: your password was changed with a code sent to your phone. If this was not you, contact SOSemergency support now.' }));
      }
    },

    /** Clusters: the person who runs it hears about someone waiting, and that person hears when they are in. */
    joinAsked(circle) {
      messenger.later('cluster_asked', async () => {
        const owner = await userRepo.findById(circle.ownerId);
        await messenger.notify({ kind: 'cluster_asked', phone: owner?.phone, address: owner?.emailVerifiedAt && owner.email, subject: 'Someone wants to join your cluster',
          words: `SOSemergency: someone wants to join ${plainName(circle.name, 'your cluster')}. Check who they are before you approve them.${link('bangasos.html')}` });
      });
    },
    joinApproved(circle, userId) {
      messenger.later('cluster_approved', async () => {
        const person = await userRepo.findById(userId);
        await messenger.notify({ kind: 'cluster_approved', phone: person?.phone, address: person?.emailVerifiedAt && person.email, subject: 'You are in the cluster',
          words: `SOSemergency: you are now in ${plainName(circle.name, 'the cluster')}.${link('bangasos.html')}` });
      });
    },

    /** Texts and emails everyone in the person's circles and clusters at once, and records how many were reached so the page can say so. */
    alertRaised(alert, circles) {
      if (!messenger.textsOn && !messenger.emailOn) return;
      messenger.later('sos', async () => {
        let done = { texted: 0, emailed: 0 };
        try {
          const me = await userRepo.findById(alert.userId);
          const people = await circlePeople(alert.userId, circles);
          const phone = me.phone ?? me.contactPhone;
          if (await messenger.mayTextSos(alert.userId)) {
            done = await reachAll(people, `SOS from ${people.name}`, `SOS from ${people.name}. They need help now.${phone ? ` Call ${local(phone)}.` : ''} See where they are:${link('bangasos.html')}`);
          }
        } finally {
          const now = await alertRepo.setTexted(alert.id, done.texted, done.emailed);
          if (now && !now.active) tellSafe(now, circles); // they pressed "I am safe" while the messages were going out
        }
      });
    },

    /** Only people who were told about the alert are told it is over. */
    alertEnded: tellSafe,
  };
}
