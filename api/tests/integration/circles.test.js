import request from 'supertest';
import { makeApp, fakeClock } from '../helpers/makeApp.js';
import { customerSignIn, bearer } from '../helpers/flows.js';

const PHONES = ['08031110001', '08031110002', '08031110003', '08031110004'];
const POINT = { lat: 6.60181, lng: 3.35152 };

/** Signs in customers and gives each one short helpers. */
async function people(t, n, from = 0) {
  const list = [];
  for (const phone of PHONES.slice(from, from + n)) {
    const { accessToken, user } = (await customerSignIn(t, phone)).body;
    const call = (method, path, body) => { const r = request(t.app)[method](path).set(bearer(accessToken)); return body ? r.send(body) : r; };
    list.push({ id: user.id, get: async () => (await call('get', '/me/circles')).body, post: (p, b = {}) => call('post', p, b), put: (p, b) => call('put', p, b) });
  }
  return list;
}
async function circleOf(t, n) {
  const group = await people(t, n);
  const [ada, ...rest] = group;
  const { id } = (await ada.post('/me/circles', { name: 'Home', yourName: 'Ada' })).body.circles[0];
  const { code } = (await ada.post(`/me/circles/${id}/invite`)).body;
  for (const [i, p] of rest.entries()) expect((await p.post('/me/circles/join', { code, yourName: `Friend ${i + 1}` })).status).toBe(200);
  return { id, code, group };
}

describe('BangaSOS circles', () => {
  test('start, invite, join: members see names and numbers; the code is not stored', async () => {
    const t = makeApp();
    const { code, group: [ada, bola] } = await circleOf(t, 2);
    const [circle] = (await bola.get()).circles;
    expect(circle).toMatchObject({ name: 'Home', isOwner: false });
    expect(circle.members.map((m) => [m.name, m.phone, m.isYou])).toEqual([['Ada', '+2348031110001', false], ['Friend 1', '+2348031110002', true]]);
    expect(JSON.stringify([...t.repos._stores.circles.values()])).not.toContain(code);
    expect((await bola.post('/me/circles/join', { code, yourName: 'Again' })).status).toBe(400);
    expect((await ada.get()).circles[0].members).toHaveLength(2);
  });

  test('an outsider learns nothing and can do nothing', async () => {
    const t = makeApp();
    const { id, group: [ada, bola] } = await circleOf(t, 2);
    const outsider = (await people(t, 1, 3))[0];
    await ada.post('/me/alert', { position: POINT });
    const alertId = (await bola.get()).alerts[0].id;
    expect(await outsider.get()).toMatchObject({ circles: [], waiting: [], myAlert: null, alerts: [] });
    for (const [path, body] of [[`/me/circles/${id}/invite`], [`/me/circles/${id}/leave`], [`/me/circles/${id}/remove`, { memberId: ada.id }], [`/circle-alerts/${alertId}/respond`, { response: 'seen' }]]) {
      expect((await outsider.post(path, body)).status).toBe(404);
    }
  });

  test('only the owner invites and removes; removal ends access to a live alert at once', async () => {
    const t = makeApp();
    const { id, group: [ada, bola, chi] } = await circleOf(t, 3);
    expect((await bola.post(`/me/circles/${id}/invite`)).status).toBe(409);
    expect((await bola.post(`/me/circles/${id}/remove`, { memberId: chi.id })).status).toBe(409);
    await ada.post('/me/alert', { position: POINT });
    expect((await bola.get()).alerts).toHaveLength(1);
    await ada.post(`/me/circles/${id}/remove`, { memberId: bola.id });
    expect((await bola.get()).alerts).toEqual([]);
    expect((await chi.get()).alerts).toHaveLength(1);
  });

  test('an owner who leaves hands over; a new invite switches off the old one; invites expire', async () => {
    const clock = fakeClock();
    const t = makeApp({ ACCESS_TOKEN_TTL_SECONDS: '3600' }, { clock });
    const { id, code, group: [ada, bola] } = await circleOf(t, 2);
    await ada.post(`/me/circles/${id}/leave`);
    expect((await bola.get()).circles[0].isOwner).toBe(true);
    expect((await ada.post('/me/circles/join', { code, yourName: 'Ada' })).body.errorCode).toBe('INVITE_INVALID');
    const fresh = (await bola.post(`/me/circles/${id}/invite`)).body.code;
    clock.advance(49 * 3600_000);
    expect((await ada.post('/me/circles/join', { code: fresh, yourName: 'Ada' })).status).toBe(400);
  });

  test('five circles at most', async () => {
    const [ada] = await people(makeApp(), 1);
    for (let i = 0; i < 5; i += 1) expect((await ada.post('/me/circles', { name: `C${i}`, yourName: 'Ada' })).status).toBe(201);
    expect((await ada.post('/me/circles', { name: 'C6', yourName: 'Ada' })).body.errorCode).toBe('TOO_MANY_CIRCLES');
  });
});

describe('BangaSOS alerts', () => {
  test('raise, follow, answer, safe: the circle sees the latest point only, and it is wiped at the end', async () => {
    const t = makeApp();
    const { group: [ada, bola] } = await circleOf(t, 2);
    expect((await ada.post('/me/alert', { note: 'Followed home' })).body.myAlert).toMatchObject({ note: 'Followed home', position: null });
    await ada.put('/me/alert/position', { position: { lat: 1, lng: 1 } });
    await ada.put('/me/alert/position', { position: POINT });
    const [alert] = (await bola.get()).alerts;
    expect(alert).toMatchObject({ name: 'Ada', phone: '+2348031110001', note: 'Followed home', position: POINT });

    await bola.post(`/circle-alerts/${alert.id}/respond`, { response: 'coming' });
    expect((await ada.get()).myAlert.responses).toMatchObject([{ name: 'Friend 1', response: 'coming' }]);

    const after = (await ada.post('/me/alert/safe')).body;
    expect(after.myAlert).toBeNull();
    expect(after.circles[0].members[0].checkedInAt).toBeTruthy();
    expect((await bola.get()).alerts).toEqual([]);
    expect([...t.repos._stores.alerts.values()][0].position).toBeNull();
    expect((await ada.post('/me/alert/safe')).status).toBe(409);
    expect((await bola.post(`/circle-alerts/${alert.id}/respond`, { response: 'seen' })).status).toBe(409);
  });

  test('pressing twice keeps one alert', async () => {
    const t = makeApp();
    const { group: [ada, bola] } = await circleOf(t, 2);
    await Promise.all([ada.post('/me/alert'), ada.post('/me/alert')]);
    expect((await bola.get()).alerts).toHaveLength(1);
    expect(t.repos.auditModel.entries.filter((e) => e.action === 'circle.alert_raised')).toHaveLength(1);
  });

  test('alone in the circle: refuses, and says to call 112', async () => {
    const [ada] = await people(makeApp(), 1);
    await ada.post('/me/circles', { name: 'Home', yourName: 'Ada' });
    const res = await ada.post('/me/alert');
    expect([res.status, res.body.errorCode]).toEqual([409, 'NO_CIRCLE']);
    expect(res.body.message).toContain('112');
  });

  test('an alert reaches only the circles it was sent to, and names stay inside a shared circle', async () => {
    const t = makeApp();
    const { group: [ada, bola] } = await circleOf(t, 2);
    const chi = (await people(t, 1, 2))[0];
    const second = (await ada.post('/me/circles', { name: 'Work', yourName: 'A. Obi' })).body.circles[1];
    const { code } = (await ada.post(`/me/circles/${second.id}/invite`)).body;
    await chi.post('/me/circles/join', { code, yourName: 'Chi' });
    await ada.post('/me/alert');
    const seen = (await chi.get()).alerts[0];
    expect(seen.name).toBe('A. Obi');
    await bola.post(`/circle-alerts/${seen.id}/respond`, { response: 'coming' });
    expect((await chi.get()).alerts[0].responses).toEqual([]); // Chi and Bola do not know each other
  });

  test('an alert nobody ended stops showing after a day, and a new one can be raised', async () => {
    const t = makeApp();
    const { group: [ada, bola] } = await circleOf(t, 2);
    await ada.post('/me/alert');
    [...t.repos._stores.alerts.values()][0].createdAt = new Date(Date.now() - 25 * 3600_000);
    expect((await bola.get()).alerts).toEqual([]);
    expect((await ada.post('/me/alert')).body.myAlert).toBeTruthy();
    expect((await bola.get()).alerts).toHaveLength(1);
  });

  test('privacy: logs and audit hold no names, notes, numbers or places', async () => {
    const t = makeApp();
    const { code, group: [ada] } = await circleOf(t, 2);
    await ada.post('/me/alert', { note: 'Followed home', position: POINT });
    const trail = JSON.stringify(t.repos.auditModel.entries) + t.lines.join('');
    for (const secret of ['Ada', 'Friend 1', 'Followed', '8031110001', '6.6018', code]) expect(trail).not.toContain(secret);
  });

  test.each([['note', { note: '<b>' }], ['position', { position: { lat: 91, lng: 0 } }], ['unexpected fields', { userId: 'x' }]])('refuses a bad %s', async (field, body) => {
    const [ada] = await people(makeApp(), 1);
    const res = await ada.post('/me/alert', body);
    expect([res.status, res.body.message.includes(field)]).toEqual([400, true]);
  });
});
