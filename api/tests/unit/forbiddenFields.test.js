import { findForbiddenFields } from '../../src/validators/forbiddenFields.js';

describe('forbidden fields (data we never collect)', () => {
  test.each(['nin', 'BVN', 'national_id', 'passport-number', 'cardNumber', 'cvv', 'driversLicense', 'diagnosis', 'medicalRecord', 'locationHistory'])(
    'flags %s',
    (key) => expect(findForbiddenFields({ [key]: 'x' })).toEqual([key]),
  );

  test('finds nested and array fields', () => {
    expect(findForbiddenFields({ a: [{ b: { nin: '1' } }] })).toEqual(['a[0].b.nin']);
  });

  test('allows ordinary fields', () => {
    expect(findForbiddenFields({ category: 'towing', city: 'Lagos' })).toEqual([]);
  });
});
