import { createLogger, sanitize } from '../../src/utils/logger.js';

describe('logger', () => {
  test('redacts personal-data keys and personal-looking values', () => {
    const out = sanitize({
      requestId: 'abc-12345',
      phone: '08012345678',
      fullName: 'Ada Obi',
      status: 200,
      note: 'hello',
      other: 'ada@example.com',
      who: '+234 801 234 5678',
    });
    expect(out).toEqual({
      requestId: 'abc-12345',
      phone: '[redacted]',
      fullName: '[redacted]',
      status: 200,
      note: '[redacted]',
      other: '[redacted]',
      who: '[redacted]',
    });
  });

  test('request ids stay readable even when they contain long digit runs', () => {
    expect(sanitize({ requestId: '12345678-1234-5678-9012-345678901234' }).requestId).toBe('12345678-1234-5678-9012-345678901234');
  });

  test('writes one JSON line and respects level', () => {
    const lines = [];
    const log = createLogger({ level: 'warn', sink: (l) => lines.push(l) });
    log.info('skipped');
    log.warn('kept', { count: 2 });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ level: 'warn', msg: 'kept', count: 2 });
  });
});
