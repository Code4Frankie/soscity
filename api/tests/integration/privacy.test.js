import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';

describe('privacy rules', () => {
  test('logs never contain query strings, bodies or personal values', async () => {
    const { app, lines } = makeApp();
    await request(app).get('/health?phone=08012345678&email=ada@example.com');
    await request(app).post('/anything').send({ fullName: 'Ada Obi', phone: '08012345678' });
    const all = lines.join('\n');
    expect(all).not.toContain('0801234');
    expect(all).not.toContain('ada@example.com');
    expect(all).not.toContain('Ada Obi');
    expect(lines.length).toBeGreaterThan(0);
  });

  test('error responses never echo user input', async () => {
    const res = await request(makeApp().app).post('/anything').send({ NIN: 'SECRET-NIN-VALUE' });
    expect(JSON.stringify(res.body)).not.toContain('SECRET-NIN-VALUE');
  });
});
