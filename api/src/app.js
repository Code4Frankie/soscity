import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestId } from './middleware/requestId.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { rejectForbiddenFields } from './validators/forbiddenFields.js';
import { liveness, readiness } from './routes/health.js';

/**
 * Every route is declared here with its access level. The access-control test
 * fails if a route exists that is not listed, so nothing is open by accident.
 */
export function createApp({ env, logger, isDbReady = () => false }) {
  const app = express();
  app.disable('x-powered-by');
  if (env.isProduction) app.set('trust proxy', 1); // Render sits behind one proxy

  app.use(requestId);
  app.use(requestLogger(logger));
  app.use(helmet());
  // Fail closed: only listed origins get CORS headers.
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  }));
  app.use(createRateLimiter(env.RATE_LIMIT_PER_MIN));
  app.use(express.json({ limit: '100kb' }));
  app.use(rejectForbiddenFields);

  const routePolicy = [];
  const route = (method, path, access, ...handlers) => {
    routePolicy.push({ method, path, access });
    app[method](path, ...handlers);
  };

  route('get', '/health', 'public', liveness(env));
  route('get', '/ready', 'public', readiness(isDbReady));

  app.locals.routePolicy = routePolicy;
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
