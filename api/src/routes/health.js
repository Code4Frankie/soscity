import { healthStatus } from '../services/health.js';

export const liveness = (env, phoneCodesAvailable, email) => (req, res) => res.json(healthStatus(env, phoneCodesAvailable, email));

export const readiness = (isDbReady) => (req, res) => {
  if (isDbReady()) return res.json({ status: 'ready' });
  return res.status(503).json({ errorCode: 'NOT_READY', message: 'The service is starting up. Please try again shortly.' });
};
