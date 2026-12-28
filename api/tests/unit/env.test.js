import { loadEnv } from '../../src/config/env.js';

const prodBase = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://localhost:27017/x',
  JWT_SECRET: 'a'.repeat(32),
  AUDIT_IP_SALT: 'b'.repeat(16),
  CORS_ORIGINS: 'https://soscity.example',
};

describe('loadEnv', () => {
  test('defaults work in development with nothing set', () => {
    const env = loadEnv({});
    expect(env.isProduction).toBe(false);
    expect(env.DEMO_MODE).toBe(false);
  });

  test('production starts with all required settings', () => {
    expect(loadEnv(prodBase).isProduction).toBe(true);
  });

  test.each(['MONGODB_URI', 'JWT_SECRET', 'AUDIT_IP_SALT', 'CORS_ORIGINS'])(
    'production refuses to start without %s',
    (key) => {
      const source = { ...prodBase };
      delete source[key];
      expect(() => loadEnv(source)).toThrow(/Refusing to start/);
    },
  );

  test('production refuses demo mode without the allow flag', () => {
    expect(() => loadEnv({ ...prodBase, DEMO_MODE: 'true' })).toThrow(/DEMO_MODE/);
  });

  test('production refuses seeding', () => {
    expect(() => loadEnv({ ...prodBase, ALLOW_SEED: 'true' })).toThrow(/ALLOW_SEED/);
  });

  test('production refuses the SMS test double and weak password hashing', () => {
    expect(() => loadEnv({ ...prodBase, SMS_PROVIDER: 'memory' })).toThrow(/SMS_PROVIDER/);
    expect(() => loadEnv({ ...prodBase, BCRYPT_ROUNDS: '8' })).toThrow(/BCRYPT_ROUNDS/);
  });

  test('SMS and email need their keys once switched on, and blank settings count as missing', () => {
    expect(() => loadEnv({ ...prodBase, SMS_PROVIDER: 'africastalking', AT_USERNAME: 'app', AT_API_KEY: '' })).toThrow(/AT_API_KEY is required/);
    expect(() => loadEnv({ ...prodBase, EMAIL_PROVIDER: 'smtp' })).toThrow(/SMTP_URL is required.*EMAIL_FROM is required/);
    expect(() => loadEnv({ ...prodBase, EMAIL_PROVIDER: 'memory' })).toThrow(/EMAIL_PROVIDER/);
    const env = loadEnv({ ...prodBase, SMS_PROVIDER: 'africastalking', AT_USERNAME: 'app', AT_API_KEY: 'k', AT_SENDER_ID: '',
      EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://user:p%40ss@mail.example:2525', EMAIL_FROM: 'SOSemergency <hello@mail.example>' });
    expect(env.AT_SENDER_ID).toBeUndefined();
    expect(env.webUrl).toBe('https://soscity.example');
    expect(loadEnv({ ...prodBase, SMS_PROVIDER: '', WEB_URL: 'https://sos.example/' })).toMatchObject({ SMS_PROVIDER: 'none', webUrl: 'https://sos.example' });
  });

  test('a wrong email address setting never prints the password inside it', () => {
    expect(() => loadEnv({ ...prodBase, EMAIL_PROVIDER: 'smtp', SMTP_URL: 'http://user:hunter2@x' })).toThrow(expect.objectContaining({ message: expect.not.stringContaining('hunter2') }));
  });

  test('error messages never contain secret values', () => {
    const secret = 'short-secret-value-123';
    try {
      loadEnv({ ...prodBase, JWT_SECRET: secret });
    } catch (e) {
      expect(e.message).not.toContain(secret);
    }
  });
});
