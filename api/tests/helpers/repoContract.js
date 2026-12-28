/** The same checks run against the in-memory and the MongoDB repositories, so they cannot drift apart. */
export function runRepoContract(name, makeRepos) {
  describe(`${name} repositories (contract)`, () => {
    let r;
    beforeEach(async () => { r = await makeRepos(); });

    test('users: create, find by id/phone/email, duplicates refused', async () => {
      const u = await r.userRepo.create({ phone: '+2348031234567', email: 'a@example.com', role: 'provider', passwordHash: 'h' });
      expect(u.id).toMatch(/^[a-f0-9]{24}$/);
      expect((await r.userRepo.findById(u.id)).phone).toBe('+2348031234567');
      expect((await r.userRepo.findByPhone('+2348031234567')).id).toBe(u.id);
      expect((await r.userRepo.findByEmail('a@example.com')).id).toBe(u.id);
      expect(await r.userRepo.findByPhone('+2348039999999')).toBeNull();
      await expect(r.userRepo.create({ phone: '+2348031234567', role: 'customer' })).rejects.toMatchObject({ code: 'DUPLICATE' });
      await expect(r.userRepo.create({ phone: '+2348030000001', email: 'a@example.com', role: 'provider' })).rejects.toMatchObject({ code: 'DUPLICATE' });
    });

    test('users: two accounts without an email do not clash', async () => {
      await r.userRepo.create({ phone: '+2348031230001', role: 'customer' });
      await expect(r.userRepo.create({ phone: '+2348031230002', role: 'customer' })).resolves.toBeDefined();
    });

    test('users: failed logins lock at the limit and the count restarts', async () => {
      const u = await r.userRepo.create({ phone: '+2348031230003', role: 'provider', passwordHash: 'h' });
      const now = new Date('2026-12-20T10:00:00Z');
      const opts = { max: 3, lockMs: 60_000, now };
      expect((await r.userRepo.registerFailedLogin(u.id, opts)).locked).toBe(false);
      expect((await r.userRepo.registerFailedLogin(u.id, opts)).locked).toBe(false);
      const third = await r.userRepo.registerFailedLogin(u.id, opts);
      expect(third.locked).toBe(true);
      expect((await r.userRepo.findById(u.id)).lockedUntil.getTime()).toBe(now.getTime() + 60_000);
      await r.userRepo.resetLoginFailures(u.id);
      expect((await r.userRepo.findById(u.id)).lockedUntil).toBeNull();
    });

    test('users: setPassword bumps tokenVersion and clears the temporary flag', async () => {
      const u = await r.userRepo.create({ phone: '+2348031230004', role: 'admin', passwordHash: 'old', mustChangePassword: true });
      const v0 = (await r.userRepo.findById(u.id)).tokenVersion ?? 0;
      const updated = await r.userRepo.setPassword(u.id, 'new');
      expect(updated.passwordHash).toBe('new');
      expect(updated.mustChangePassword).toBe(false);
      expect(updated.tokenVersion).toBe(v0 + 1);
    });

    test('otp: counts, active lookup, attempts, single use', async () => {
      const now = new Date('2026-12-20T10:00:00Z');
      const c = await r.otpRepo.create({ phoneHash: 'ph1', purpose: 'login', codeHash: 'ch', createdAt: now, expiresAt: new Date(now.getTime() + 300_000) });
      expect((await r.otpRepo.latestCreatedAt('ph1')).getTime()).toBe(now.getTime());
      expect(await r.otpRepo.countSince('ph1', new Date(now.getTime() - 1000))).toBe(1);
      expect(await r.otpRepo.countSince('ph1', new Date(now.getTime() + 1000))).toBe(0);
      expect((await r.otpRepo.findActive('ph1', 'login', now)).id).toBe(c.id);
      expect(await r.otpRepo.findActive('ph1', 'register', now)).toBeNull();
      expect(await r.otpRepo.findActive('ph1', 'login', new Date(now.getTime() + 400_000))).toBeNull();
      expect(await r.otpRepo.incrementAttempts(c.id)).toBe(1);
      expect(await r.otpRepo.consume(c.id)).toBe(true);
      expect(await r.otpRepo.consume(c.id)).toBe(false);
      expect(await r.otpRepo.findActive('ph1', 'login', now)).toBeNull();
    });

    test('sessions: find by hash, revoke once, revoke all for a user', async () => {
      const exp = new Date('2027-01-20T10:00:00Z');
      const s = await r.sessionRepo.create({ userId: 'u1', tokenHash: 'th1', expiresAt: exp });
      await r.sessionRepo.create({ userId: 'u1', tokenHash: 'th2', expiresAt: exp });
      expect((await r.sessionRepo.findByHash('th1')).id).toBe(s.id);
      expect(await r.sessionRepo.findByHash('nope')).toBeNull();
      expect(await r.sessionRepo.revoke(s.id)).toBe(true);
      expect(await r.sessionRepo.revoke(s.id)).toBe(false);
      await r.sessionRepo.setReplacedBy(s.id, 'next');
      expect((await r.sessionRepo.findByHash('th1')).replacedBy).toBe('next');
      await r.sessionRepo.revokeAllForUser('u1');
      expect((await r.sessionRepo.findByHash('th2')).revokedAt).toBeTruthy();
    });

    test('profiles: one per user, upsert replaces fields, status changes', async () => {
      expect(await r.profileRepo.findByUserId('user-1')).toBeNull();
      const base = {
        displayName: 'Demo Tow', accountType: 'corporate', description: '', categories: ['towing-recovery'],
        coverage: [{ city: 'lagos', citywide: true, areas: [] }], contactPhones: ['+2348020000001'],
        contactEmail: null, addressLine: null, cacNumber: 'RC123456',
        availability: { is24Hours: true, emergencyCallouts: false, hours: [] }, status: 'draft', isTestData: true,
      };
      const first = await r.profileRepo.upsertForUser('user-1', base);
      expect(first.id).toMatch(/^[a-f0-9]{24}$/);
      expect(first.status).toBe('draft');
      const second = await r.profileRepo.upsertForUser('user-1', { ...base, displayName: 'Demo Tow 2', cacNumber: null });
      expect(second.id).toBe(first.id);
      const found = await r.profileRepo.findByUserId('user-1');
      expect(found.displayName).toBe('Demo Tow 2');
      expect(found.cacNumber).toBeNull();
      expect(found.categories).toEqual(['towing-recovery']);
      expect(found.coverage[0]).toMatchObject({ city: 'lagos', citywide: true });
      const pending = await r.profileRepo.setStatus(first.id, 'pending_review', { submittedAt: new Date('2026-12-20T10:00:00Z') });
      expect(pending.status).toBe('pending_review');
      expect(pending.submittedAt.getTime()).toBe(new Date('2026-12-20T10:00:00Z').getTime());
      expect(await r.profileRepo.findByUserId('user-2')).toBeNull();
    });

    test('profiles: atomic status move, find by id, list with filter and paging', async () => {
      const mk = (n, status) => r.profileRepo.upsertForUser(`user-${n}`, {
        displayName: `Demo ${n}`, accountType: 'artisan', description: '', categories: [], coverage: [], contactPhones: [],
        contactEmail: null, addressLine: null, cacNumber: null,
        availability: { is24Hours: true, emergencyCallouts: false, hours: [] }, status, isTestData: true,
      });
      const a = await mk(1, 'pending_review');
      await new Promise((res) => { setTimeout(res, 15); });
      const b = await mk(2, 'pending_review');
      await new Promise((res) => { setTimeout(res, 15); });
      await mk(3, 'verified');

      expect((await r.profileRepo.findById(a.id)).displayName).toBe('Demo 1');
      expect(await r.profileRepo.findById('0'.repeat(24))).toBeNull();

      expect(await r.profileRepo.setStatusIf(a.id, ['verified'], 'suspended')).toBeNull(); // wrong starting state
      const moved = await r.profileRepo.setStatusIf(a.id, ['pending_review'], 'verified', { verifiedBy: 'admin-1', reviewReason: null });
      expect(moved.status).toBe('verified');
      expect(moved.verifiedBy).toBe('admin-1');
      expect(await r.profileRepo.setStatusIf(a.id, ['pending_review'], 'verified')).toBeNull(); // cannot be done twice

      const pending = await r.profileRepo.list({ status: 'pending_review', limit: 10 });
      expect(pending.items.map((p) => p.id)).toEqual([b.id]);
      const all = await r.profileRepo.list({ status: 'all', limit: 2 });
      expect(all.items).toHaveLength(2);
      expect(all.nextCursor).toBeTruthy();
      const rest = await r.profileRepo.list({ status: 'all', limit: 2, cursor: all.nextCursor });
      expect(rest.items).toHaveLength(1);
      expect(rest.nextCursor).toBeNull();
      expect(new Set([...all.items, ...rest.items].map((p) => p.id)).size).toBe(3);
    });

    test('profiles: search by service, place, opening times, with paging; only verified entries', async () => {
      const mk = (n, over = {}) => r.profileRepo.upsertForUser(`s-${n}`, {
        displayName: `Demo ${n}`, accountType: 'artisan', description: '', categories: ['plumber'],
        coverage: [{ city: 'lagos', citywide: false, areas: ['ikeja'] }], contactPhones: [], contactEmail: null, addressLine: null,
        cacNumber: null, availability: { is24Hours: true, emergencyCallouts: false, hours: [] }, status: 'verified', isTestData: true, ...over,
      });
      const names = async (q) => (await r.profileRepo.search(q)).items.map((p) => p.displayName);
      await mk(1);
      await mk(2, { coverage: [{ city: 'lagos', citywide: true, areas: [] }] });
      await mk(3, { status: 'pending_review' });
      await mk(4, { categories: ['locksmith'], coverage: [{ city: 'lagos', citywide: false, areas: ['lekki'] }, { city: 'abuja', citywide: true, areas: [] }],
        availability: { is24Hours: false, emergencyCallouts: false, hours: [{ day: 1, open: '08:00', close: '12:00' }, { day: 2, open: '14:00', close: '18:00' }] } });
      await mk(5, { kind: 'listing', categories: ['gov-police'] });

      expect(await names({})).toEqual(['Demo 1', 'Demo 2', 'Demo 4', 'Demo 5']);
      expect(await names({ category: 'plumber' })).toEqual(['Demo 1', 'Demo 2']);
      expect(await names({ city: 'lagos', area: 'lekki' })).toEqual(['Demo 2', 'Demo 4']);
      expect(await names({ city: 'abuja', area: 'wuse' })).toEqual(['Demo 4']); // the whole-city flag belongs to Abuja only
      expect(await names({ category: 'locksmith', city: 'lagos', area: 'ikeja' })).toEqual([]);
      expect(await names({ allDay: true })).toEqual(['Demo 1', 'Demo 2', 'Demo 5']);
      expect(await names({ category: 'locksmith', open: { day: 1, time: '08:00' } })).toEqual(['Demo 4']);
      expect(await names({ category: 'locksmith', open: { day: 1, time: '12:00' } })).toEqual([]);
      expect(await names({ category: 'locksmith', open: { day: 1, time: '15:00' } })).toEqual([]); // Tuesday's hours do not count on Monday

      const one = await r.profileRepo.search({ limit: 3 });
      const two = await r.profileRepo.search({ limit: 3, cursor: one.nextCursor });
      expect([one.items.length, two.items.map((p) => p.displayName), two.nextCursor]).toEqual([3, ['Demo 5'], null]);
      expect((await r.profileRepo.list({ status: 'all' })).items).toHaveLength(4); // the review queue leaves listings out
      expect((await r.profileRepo.list({ kind: 'listing' })).items.map((p) => p.displayName)).toEqual(['Demo 5']);
    });

    test('requests: who can see them, one winner, give back, close', async () => {
      const t0 = new Date('2026-12-20T10:00:00Z');
      const since = new Date(t0.getTime() - 1000);
      const mk = (n, over = {}) => r.requestRepo.create({
        tokenHash: `h${n}`, category: 'plumber', city: 'lagos', area: 'ikeja', phone: '+2348031234567',
        createdAt: new Date(t0.getTime() + n), purgeAt: new Date('2099-01-01'), ...over,
      });
      const me = { profileId: 'p1', categories: ['plumber'], coverage: [{ city: 'lagos', citywide: false, areas: ['ikeja'] }], since };
      const a = await mk(1);
      const mine = await mk(2, { targetProfileId: 'p1', customerId: 'c1', position: { lat: 6.6, lng: 3.35 } });
      await mk(3, { targetProfileId: 'p2' });
      await mk(4, { area: 'lekki' });
      await mk(5, { category: 'locksmith' });
      await mk(6, { createdAt: new Date(t0.getTime() - 5000) }); // too old

      expect((await r.requestRepo.listOpenFor(me)).map((x) => x.id)).toEqual([mine.id, a.id]);
      expect(await r.requestRepo.listOpenFor({ ...me, categories: [] })).toEqual([]);
      expect(await r.requestRepo.countOpenByPhone('+2348031234567', since)).toBe(5);
      expect((await r.requestRepo.findByTokenHash('h2')).position).toEqual({ lat: 6.6, lng: 3.35 });
      expect((await r.requestRepo.listByCustomer('c1')).map((x) => x.id)).toEqual([mine.id]);

      await r.requestRepo.addAlerted(a.id, 2);
      await r.requestRepo.addAlerted(a.id, 1);
      expect((await r.requestRepo.findById(a.id)).alerted).toBe(3);

      const race = await Promise.all(['p1', 'p2', 'p3'].map((profileId) => r.requestRepo.accept(a.id, { profileId, since, now: t0 })));
      expect(race.filter(Boolean)).toHaveLength(1); // three at once, one winner
      const winner = race.find(Boolean).profileId;
      expect((await r.requestRepo.listByProvider(winner)).map((x) => x.id)).toEqual([a.id]);
      expect(await r.requestRepo.accept(mine.id, { profileId: 'p2', since, now: t0 })).toBeNull(); // sent to p1 only

      expect(await r.requestRepo.move(a.id, { from: ['accepted'], profileId: 'someone-else', set: { status: 'completed' } })).toBeNull();
      const back = await r.requestRepo.move(a.id, { from: ['accepted'], profileId: winner, releasedBy: winner, set: { status: 'open', profileId: null } });
      expect([back.status, back.profileId, back.releasedBy]).toEqual(['open', null, [winner]]);
      expect(await r.requestRepo.accept(a.id, { profileId: winner, since, now: t0 })).toBeNull(); // not offered to them again
      expect((await r.requestRepo.accept(a.id, { profileId: 'p9', since, now: t0 })).status).toBe('accepted');
      expect(await r.requestRepo.findById('0'.repeat(24))).toBeNull();
    });

    test('circles: joining respects the invite, the limit and doubles; owners hand over; empty circles go', async () => {
      const now = new Date('2026-12-20T10:00:00Z');
      const later = new Date(now.getTime() + 1000);
      const member = (userId) => ({ userId, name: userId, joinedAt: now, checkedInAt: null });
      const c = await r.circleRepo.create({ name: 'Home', ownerId: 'u1', members: [member('u1')], createdAt: now });
      const join = (userId, over = {}) => r.circleRepo.join({ inviteHash: 'ih', now, max: 3, member: member(userId), ...over });
      expect(await join('u2')).toBeNull();
      await r.circleRepo.setInvite(c.id, 'ih', later);
      expect(await join('u2', { now: later })).toBeNull(); // expired
      expect(await join('u1')).toBeNull(); // already in
      const results = await Promise.all(['u2', 'u3', 'u4', 'u5'].map((u) => join(u)));
      expect(results.filter(Boolean)).toHaveLength(2); // room for two more, however many try at once
      expect((await r.circleRepo.findById(c.id)).members).toHaveLength(3);

      await r.circleRepo.checkIn('u1', later);
      const [seen] = await r.circleRepo.listForUser('u1');
      expect(seen.members.map((m) => m.checkedInAt?.getTime() ?? null)).toEqual([later.getTime(), null, null]);

      const heir = seen.members[1].userId;
      await r.circleRepo.removeMember(c.id, 'u1');
      expect(await r.circleRepo.findById(c.id)).toMatchObject({ ownerId: heir, inviteHash: null });
      expect(await r.circleRepo.listForUser('u1')).toEqual([]);
      for (const m of seen.members.slice(1)) await r.circleRepo.removeMember(c.id, m.userId);
      expect(await r.circleRepo.findById(c.id)).toBeNull();
    });

    test('clusters: asking and approving are single steps; leaders are limited and take over first', async () => {
      const now = new Date('2026-12-20T10:00:00Z');
      const later = new Date('2026-12-21T10:00:00Z');
      const person = (userId) => ({ userId, name: userId, askedAt: now });
      const c = await r.circleRepo.create({ name: 'Estate', kind: 'cluster', ownerId: 'o', members: [{ userId: 'o', name: 'o', joinedAt: now }], createdAt: now });
      await r.circleRepo.setInvite(c.id, 'clu', later);
      const ask = (userId, over = {}) => r.circleRepo.ask({ inviteHash: 'clu', now, max: 3, person: person(userId), ...over });
      const approve = (userId, max = 3) => r.circleRepo.approve(c.id, { max, member: { userId, name: userId, joinedAt: now } });
      expect(await r.circleRepo.join({ inviteHash: 'clu', now, max: 12, member: { userId: 'x', name: 'x' } })).toBeNull(); // no way round approval
      expect(await ask('o')).toBeNull(); // already in
      expect(await ask('a', { now: later })).toBeNull(); // expired
      expect((await Promise.all([ask('a'), ask('a')])).filter(Boolean)).toHaveLength(1);
      expect((await Promise.all(['b', 'c', 'd', 'e'].map((u) => ask(u)))).filter(Boolean)).toHaveLength(2); // the waiting list has a limit
      expect(await r.circleRepo.listForUser('a')).toEqual([]);
      expect((await r.circleRepo.listWaiting('a')).map((x) => x.id)).toEqual([c.id]);
      expect(await approve('stranger')).toBeNull();
      const inLine = (await r.circleRepo.findById(c.id)).pending.map((p) => p.userId);
      expect((await Promise.all(inLine.map((u) => approve(u)))).filter(Boolean)).toHaveLength(2); // room for two more
      const after = await r.circleRepo.findById(c.id);
      expect(after.pending).toHaveLength(1);
      expect(await r.circleRepo.dropWaiting(c.id, after.pending[0].userId)).toBe(true);
      expect(await r.circleRepo.dropWaiting(c.id, 'stranger')).toBe(false);
      const [, first, second] = after.members.map((m) => m.userId);
      expect(await r.circleRepo.setLeader(c.id, 'stranger', true, 1)).toBe(false);
      expect(await r.circleRepo.setLeader(c.id, second, true, 1)).toBe(true);
      expect(await r.circleRepo.setLeader(c.id, second, true, 1)).toBe(true);
      expect(await r.circleRepo.setLeader(c.id, first, true, 1)).toBe(false);
      await r.circleRepo.removeMember(c.id, 'o');
      expect(await r.circleRepo.findById(c.id)).toMatchObject({ ownerId: second, leaders: [], inviteHash: null });
      expect((await r.circleRepo.findByInvite('clu', now))).toBeNull();
    });

    test('a typed number is kept only for accounts with no checked one', async () => {
      const mail = await r.userRepo.create({ email: 'c1@example.com', role: 'customer' });
      const phone = await r.userRepo.create({ phone: '+2348031119999', role: 'customer' });
      expect(await r.userRepo.setContactPhone(mail.id, '+2348031118888')).toBe(true);
      expect(await r.userRepo.findById(mail.id)).toMatchObject({ contactPhone: '+2348031118888' });
      expect(await r.userRepo.findByPhone('+2348031118888')).toBeNull(); // it can never be used to sign in
      expect(await r.userRepo.setContactPhone(phone.id, '+2348031118888')).toBe(false);
    });

    test('circle alerts: one live alert per person, latest point only, one answer each', async () => {
      const now = new Date('2026-12-20T10:00:00Z');
      const since = new Date(now.getTime() - 1000);
      const data = { userId: 'u1', circleIds: ['c1', 'c2'], note: '', createdAt: now, purgeAt: new Date('2099-01-01') };
      const made = (await Promise.all([1, 2, 3].map(() => r.alertRepo.createIfNone(data)))).map((x) => x.created).filter(Boolean);
      expect(made).toHaveLength(1);
      const { id } = made[0];
      await r.alertRepo.setPosition('u1', { lat: 1, lng: 1, at: now });
      await r.alertRepo.setPosition('u1', { lat: 2, lng: 2, at: now });
      expect((await r.alertRepo.findActive('u1', since)).position).toMatchObject({ lat: 2, lng: 2 });
      expect(await r.alertRepo.findActive('u1', now)).toBeNull();
      expect((await r.alertRepo.listActive(['c2'], since)).map((a) => a.id)).toEqual([id]);
      expect(await r.alertRepo.listActive(['c9'], since)).toEqual([]);
      expect(await r.alertRepo.respond(id, { userId: 'u2', response: 'seen', at: now })).toBe(true);
      expect(await r.alertRepo.respond(id, { userId: 'u2', response: 'coming', at: now })).toBe(true);
      expect((await r.alertRepo.findById(id)).responses).toMatchObject([{ userId: 'u2', response: 'coming' }]);
      expect((await r.alertRepo.findById(id)).texted).toBeNull();
      expect(await r.alertRepo.setTexted(id, 2)).toMatchObject({ texted: 2, active: true });
      expect(await r.alertRepo.end('u1', now)).toMatchObject({ active: false, position: null, texted: 2 });
      expect(await r.alertRepo.end('u1', now)).toBeNull();
      expect(await r.alertRepo.respond(id, { userId: 'u3', response: 'seen', at: now })).toBe(false);
      expect(await r.alertRepo.setPosition('u1', { lat: 3, lng: 3, at: now })).toBe(false);
      expect((await r.alertRepo.createIfNone(data)).created).toBeTruthy(); // free to raise another
      await r.alertRepo.endStale('u1', now);
      expect((await r.alertRepo.createIfNone(data)).created).toBeTruthy();
    });

    test('complaints: newest first, paging, closed once', async () => {
      const mk = (n) => r.complaintRepo.create({ profileId: `p${n}`, reason: 'other', purgeAt: new Date('2099-01-01') });
      const [a, b, c] = [await mk(1), await mk(2), await mk(3)];
      const one = await r.complaintRepo.list({ limit: 2 });
      expect(one.items.map((x) => x.id)).toEqual([c.id, b.id]);
      expect((await r.complaintRepo.list({ limit: 2, cursor: one.nextCursor })).items.map((x) => x.id)).toEqual([a.id]);
      expect(await r.complaintRepo.resolve(b.id, { outcome: 'warned', resolvedAt: new Date() })).toMatchObject({ status: 'resolved', outcome: 'warned' });
      expect(await r.complaintRepo.resolve(b.id, { outcome: 'other', resolvedAt: new Date() })).toBeNull();
      expect((await r.complaintRepo.list({ status: 'resolved' })).items.map((x) => x.id)).toEqual([b.id]);
      expect((await r.complaintRepo.list({})).nextCursor).toBeNull();
    });

    test('counters: never pass the limit, however many ask at once', async () => {
      const take = (key) => r.counterRepo.take(key, 3, new Date('2099-01-01'));
      const got = await Promise.all(Array.from({ length: 8 }, () => take('a')));
      expect(got.filter(Boolean)).toHaveLength(3);
      expect(await take('a')).toBe(false);
      expect(await take('b')).toBe(true);
    });

    test('audit: list newest first with filters and paging', async () => {
      const t0 = new Date('2026-12-20T10:00:00Z').getTime();
      for (let i = 0; i < 5; i += 1) {
        await r.auditModel.create({
          at: new Date(t0 + i * 1000), actorRole: i % 2 ? 'admin' : 'system', action: i < 3 ? 'auth.login_failed' : 'admin.provider_viewed',
        });
      }
      const page1 = await r.auditModel.list({ limit: 2 });
      expect(page1.items.map((e) => e.at.getTime())).toEqual([t0 + 4000, t0 + 3000]);
      const page2 = await r.auditModel.list({ limit: 2, cursor: page1.nextCursor });
      expect(page2.items.map((e) => e.at.getTime())).toEqual([t0 + 2000, t0 + 1000]);
      const page3 = await r.auditModel.list({ limit: 2, cursor: page2.nextCursor });
      expect(page3.items).toHaveLength(1);
      expect(page3.nextCursor).toBeNull();
      expect((await r.auditModel.list({ action: 'auth.login_failed' })).items).toHaveLength(3);
      expect((await r.auditModel.list({ actorRole: 'admin' })).items).toHaveLength(2);
      const windowed = await r.auditModel.list({ from: new Date(t0 + 1000), to: new Date(t0 + 3000) });
      expect(windowed.items).toHaveLength(3);
    });
  });
}
