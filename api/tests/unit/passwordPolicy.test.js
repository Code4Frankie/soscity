import { newPassword } from '../../src/validators/auth.js';

describe('password policy', () => {
  test.each(['Correct-Horse-42', 'a-long-enough-one', 'x'.repeat(72)])('accepts %s', (p) => {
    expect(newPassword.validate(p).error).toBeUndefined();
  });
  test.each(['short', 'password123', 'PASSWORD123', '1234567890', 'x'.repeat(73), ''])('rejects %p', (p) => {
    expect(newPassword.validate(p).error).toBeDefined();
  });
});
