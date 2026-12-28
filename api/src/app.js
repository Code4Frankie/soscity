import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestId } from './middleware/requestId.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { rejectForbiddenFields } from './validators/forbiddenFields.js';
import { liveness, readiness } from './routes/health.js';
import { requireAccess } from './middleware/auth.js';
import { buildServices } from './services/index.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerProviderProfileRoutes } from './routes/providerProfile.js';
import { registerReferenceRoutes } from './routes/reference.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerDirectoryRoutes } from './routes/directory.js';
import { registerListingRoutes } from './routes/listings.js';
import { registerCircleRoutes } from './routes/circles.js';
import { registerComplaintRoutes } from './routes/complaints.js';
import { registerRequestRoutes } from './routes/requests.js';

/**
 * Every route is declared here with its access level. The access-control test
 * fails if a route exists that is not listed, so nothing is open by accident.
 */
export function createApp({
  env, logger, isDbReady = () => false, deps, secret = env.JWT_SECRET, extraRoutes,
}) {
  const services = buildServices({ env, logger, deps, secret });
  const app = express();
  app.disable('x-powered-by');
  if (env.isProduction) app.set('trust proxy', 1); // Render sits behind one proxy

  app.use(requestId);
  app.use(requestLogger(logger));
  app.use(helmet());
  // Fail closed: only listed origins get CORS headers.
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  }));
  app.use(createRateLimiter(env.RATE_LIMIT_PER_MIN));
  app.use(express.json({ limit: '100kb' }));
  app.use(rejectForbiddenFields);

  const routePolicy = [];
  // access: 'public' | 'authenticated' | [roles]. Anything not public is authenticated and role-checked here,
  // so a route cannot forget its guard.
  const route = (method, path, access, ...handlers) => {
    routePolicy.push({ method, path, access });
    const guards = access === 'public' ? [] : [services.authenticate, requireAccess(access, path)];
    app[method](path, ...guards, ...handlers);
  };

  route('get', '/health', 'public', liveness(env, services.phoneCodesAvailable, services.messenger.emailOn, services.emailCodesAvailable));
  route('get', '/ready', 'public', readiness(isDbReady));

  const authLimiter = createRateLimiter(env.AUTH_RATE_LIMIT_PER_MIN);
  registerAuthRoutes(route, { auth: services.auth, authLimiter });
  registerReferenceRoutes(route);
  registerProviderProfileRoutes(route, { profiles: services.profiles });
  registerDirectoryRoutes(route, { directory: services.directory });
  registerRequestRoutes(route, {
    requests: services.requests, identify: services.identify,
    requestLimiter: createRateLimiter(env.HELP_REQUEST_LIMIT_PER_MIN),
  });
  registerComplaintRoutes(route, { complaints: services.complaints, reportLimiter: createRateLimiter(env.HELP_REQUEST_LIMIT_PER_MIN) });
  registerCircleRoutes(route, { circles: services.circles });
  registerListingRoutes(route, { listings: services.listings });
  registerAdminRoutes(route, { providers: services.adminProviders, auditView: services.auditView });
  if (extraRoutes) extraRoutes(route); // tests only
  app.locals.routePolicy = routePolicy;
  app.locals.idle = services.messenger.idle;
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
