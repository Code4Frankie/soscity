import request from 'supertest';
import { makeApp } from '../helpers/makeApp.js';

describe('health endpoints', () => {
  test('GET /health is public and reports demo flag', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', demoMode: false });
  });

  test('health flag shows demo mode when it is on', async () => {
    const { app } = makeApp({ DEMO_MODE: 'true' });
    expect((await request(app).get('/health')).body.demoMode).toBe(true);
  });

  test('GET /ready is 503 with the standard error shape when the database is down', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ errorCode: 'NOT_READY', message: expect.any(String) });
  });

  test('GET /ready is 200 when the database is up', async () => {
    const { app } = makeApp({}, { dbReady: true });
    expect((await request(app).get('/ready')).status).toBe(200);
  });
});
