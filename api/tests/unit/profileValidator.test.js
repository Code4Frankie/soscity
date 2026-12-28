import { profileSchema } from '../../src/validators/providerProfile.js';

const ok = (over = {}) => ({ displayName: 'Ada Motors', ...over });
const check = (v) => profileSchema.validate(v);

describe('provider profile validation', () => {
  test('only a display name is needed to save a draft; the rest gets safe defaults', () => {
    const { value, error } = check(ok());
    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      description: '', categories: [], coverage: [], contactPhones: [],
      availability: { is24Hours: false, emergencyCallouts: false, hours: [] },
    });
  });

  test.each([
    ['', 'empty name'], ['A', 'one character'], ['<script>alert(1)</script>', 'markup'], ['x'.repeat(81), 'too long'],
  ])('rejects display name %p (%s)', (name) => expect(check(ok({ displayName: name })).error).toBeDefined());

  test('accepts ordinary business names', () => {
    for (const name of ["Ada's Auto & Tyres (Ikeja)", 'Okonkwo/Sons Ltd.', 'Bello-Peters 24']) {
      expect(check(ok({ displayName: name })).error).toBeUndefined();
    }
  });

  test('descriptions are plain text only', () => {
    expect(check(ok({ description: 'We tow cars fast.' })).error).toBeUndefined();
    expect(check(ok({ description: 'Call <b>now</b>' })).error).toBeDefined();
    expect(check(ok({ description: 'x'.repeat(601) })).error).toBeDefined();
  });

  test('categories must be real, selectable ones (not groups), at most five, no repeats', () => {
    expect(check(ok({ categories: ['towing-recovery', 'ambulance'] })).error).toBeUndefined();
    expect(check(ok({ categories: ['vehicle-help'] })).error).toBeDefined(); // a group
    expect(check(ok({ categories: ['not-a-category'] })).error).toBeDefined();
    expect(check(ok({ categories: ['ambulance', 'ambulance'] })).error).toBeDefined();
    expect(check(ok({ categories: ['towing-recovery', 'auto-mechanic', 'mobile-mechanic', 'vulcanizer-tyres', 'auto-electrician', 'fuel-delivery'] })).error).toBeDefined();
  });

  test('coverage: areas must belong to their city, and something must be chosen', () => {
    expect(check(ok({ coverage: [{ city: 'lagos', areas: ['ikeja', 'lekki'] }] })).error).toBeUndefined();
    expect(check(ok({ coverage: [{ city: 'abuja', citywide: true }] })).error).toBeUndefined();
    expect(check(ok({ coverage: [{ city: 'lagos', areas: ['wuse'] }] })).error).toBeDefined(); // Abuja area in Lagos
    expect(check(ok({ coverage: [{ city: 'lagos', areas: [] }] })).error).toBeDefined(); // nothing chosen
    expect(check(ok({ coverage: [{ city: 'kano', citywide: true }] })).error).toBeDefined(); // not a launch city
    expect(check(ok({ coverage: [{ city: 'lagos', citywide: true }, { city: 'lagos', citywide: true }] })).error).toBeDefined();
  });

  test('contact phones are normalised, de-duplicated and limited to three Nigerian numbers', () => {
    const { value, error } = check(ok({ contactPhones: ['08031234567', '+234 803 123 4567', '07011112222'] }));
    expect(error).toBeUndefined();
    expect(value.contactPhones).toEqual(['+2348031234567', '+2347011112222']);
    expect(check(ok({ contactPhones: ['12345'] })).error).toBeDefined();
    expect(check(ok({ contactPhones: ['08031234567', '08031234568', '08031234569', '08031234560'] })).error).toBeDefined();
  });

  test('opening hours: valid times, open before close, no overlaps on a day', () => {
    const hours = (h) => ok({ availability: { is24Hours: false, hours: h } });
    expect(check(hours([{ day: 1, open: '08:00', close: '12:00' }, { day: 1, open: '13:00', close: '18:00' }])).error).toBeUndefined();
    expect(check(hours([{ day: 1, open: '18:00', close: '08:00' }])).error).toBeDefined();
    expect(check(hours([{ day: 1, open: '08:00', close: '12:00' }, { day: 1, open: '11:00', close: '14:00' }])).error).toBeDefined();
    expect(check(hours([{ day: 8, open: '08:00', close: '12:00' }])).error).toBeDefined();
    expect(check(hours([{ day: 1, open: '8am', close: '5pm' }])).error).toBeDefined();
    expect(check(ok({ availability: { hours: [] } })).error).toBeDefined(); // is24Hours is required when availability is given
  });

  test('CAC number format and email are checked and normalised', () => {
    expect(check(ok({ cacNumber: 'rc123456' })).value.cacNumber).toBe('RC123456');
    expect(check(ok({ cacNumber: 'hello' })).error).toBeDefined();
    expect(check(ok({ contactEmail: 'Ada@Example.COM' })).value.contactEmail).toBe('ada@example.com');
    expect(check(ok({ contactEmail: 'nope' })).error).toBeDefined();
  });

  test('unknown fields are rejected (no setting your own status, role or owner)', () => {
    for (const extra of [{ status: 'verified' }, { userId: 'abc' }, { role: 'admin' }, { accountType: 'corporate' }]) {
      expect(check(ok(extra)).error).toBeDefined();
    }
  });
});
