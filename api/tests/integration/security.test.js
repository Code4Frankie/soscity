import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';

describe('security basics', () => {
  test('sets security headers and hides the framework', async () => {
    const res = await request(makeApp().app).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeDefined();
  });

  test('CORS allows listed origins only', async () => {
    const { app } = makeApp();
    const ok = await request(app).get('/health').set('Origin', 'http://allowed.test');
    const bad = await request(app).get('/health').set('Origin', 'http://evil.test');
    expect(ok.headers['access-control-allow-origin']).toBe('http://allowed.test');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('unknown routes return the standard 404 shape', async () => {
    const res = await request(makeApp().app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ errorCode: 'NOT_FOUND', message: expect.any(String) });
  });

  test('malformed JSON returns the standard 400 shape, not a stack trace', async () => {
    const res = await request(makeApp().app).post('/anything').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('BAD_REQUEST');
    expect(JSON.stringify(res.body)).not.toMatch(/\n\s+at |node_modules/);
  });

  test('rate limit returns 429 with the standard shape', async () => {
    const { app } = makeApp({ RATE_LIMIT_PER_MIN: '3' });
    for (let i = 0; i < 3; i += 1) await request(app).get('/health');
    const res = await request(app).get('/health');
    expect(res.status).toBe(429);
    expect(res.body.errorCode).toBe('RATE_LIMITED');
  });

  test('requests with data we never collect are refused', async () => {
    const res = await request(makeApp().app).post('/anything').send({ profile: { BVN: '123' } });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('FIELD_NOT_ACCEPTED');
  });
});
