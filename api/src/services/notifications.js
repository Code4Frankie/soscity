import { categories, cities } from '../config/taxonomy.js';
import { MAX_PROVIDERS_ALERTED } from '../config/messages.js';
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

  async function circlePhones(userId, members) {
    const ids = [...new Set(members.map((m) => m.userId))].filter((id) => id !== userId);
    const people = await Promise.all(ids.map((id) => userRepo.findById(id)));
    return {
      phones: people.filter((u) => u?.status === 'active').map((u) => u.phone),
      name: plainName(members.find((m) => m.userId === userId)?.name, 'Someone in your circle'),
    };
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
    if (!alert.texted) return;
    messenger.later('sos_ended', async () => {
      const members = circles.filter((c) => alert.circleIds.includes(c.id)).flatMap((c) => c.members);
      const { phones, name } = await circlePhones(alert.userId, members);
      if (phones.length) await messenger.urgent(phones, `SOSemergency: ${name} has ended their SOS alert and says they are safe.`);
    });
  }

  return {
    requestOpened(request, providers) {
      messenger.later('request_open', async () => {
        const words = `SOSemergency: someone needs ${categoryName(request.category)} in ${areaName(request.city, request.area)}. Be first to accept:${link('inbox.html')}`;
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

    /** Texts everyone in the person's circles at once, and records how many were reached so the page can say so. */
    alertRaised(alert, circles) {
      if (!messenger.textsOn) return;
      messenger.later('sos', async () => {
        let texted = 0;
        try {
          const me = await userRepo.findById(alert.userId);
          const { phones, name } = await circlePhones(alert.userId, circles.flatMap((c) => c.members));
          if (phones.length && await messenger.mayTextSos(alert.userId)) {
            texted = await messenger.urgent(phones, `SOS from ${name}. They need help now. Call ${local(me.phone)}. See where they are:${link('bangasos.html')}`);
          }
        } finally {
          const now = await alertRepo.setTexted(alert.id, texted);
          if (now && !now.active) tellSafe(now, circles); // they pressed "I am safe" while the texts were going out
        }
      });
    },

    /** Only people who were told about the alert are told it is over. */
    alertEnded: tellSafe,
  };
}
