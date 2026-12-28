import { normalisePhone } from '../../src/utils/phone.js';

describe('normalisePhone', () => {
  test.each([
    ['08031234567', '+2348031234567'],
    ['0803 123 4567', '+2348031234567'],
    ['2348031234567', '+2348031234567'],
    ['+234 803 123 4567', '+2348031234567'],
    ['07011112222', '+2347011112222'],
    ['09012345678', '+2349012345678'],
  ])('accepts %s', (input, expected) => expect(normalisePhone(input)).toBe(expected));

  test.each(['', '12345', '0603123456', '08031234', '+14155552671', '080312345678', 'abc', null, undefined, 8031234567])(
    'rejects %p',
    (input) => expect(normalisePhone(input)).toBeNull(),
  );
});
