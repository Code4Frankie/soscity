import { validate } from '../validators/validate.js';
import { createRequestSchema, trackSchema } from '../validators/requests.js';
import { noBodySchema } from '../validators/providerProfile.js';
import { goodId } from '../middleware/goodId.js';

const ctx = (req) => ({ ip: req.ip, requestId: req.id });

/** The tracking code travels in the body, never in the address, so it cannot end up in server logs. */
export function registerRequestRoutes(route, { requests, identify, requestLimiter }) {
  route('post', '/requests', 'public', requestLimiter, identify, validate(createRequestSchema), async (req, res) => {
    res.status(201).json(await requests.create({ input: req.body, user: req.user, ctx: ctx(req) }));
  });
  route('post', '/requests/track', 'public', validate(trackSchema), async (req, res) => {
    res.json(await requests.track(req.body.token));
  });
  route('post', '/requests/cancel', 'public', validate(trackSchema), async (req, res) => {
    res.json(await requests.cancel({ token: req.body.token, ctx: ctx(req) }));
  });
  route('post', '/requests/widen', 'public', validate(trackSchema), async (req, res) => {
    res.json(await requests.widen({ token: req.body.token, ctx: ctx(req) }));
  });

  route('get', '/me/requests', ['customer'], async (req, res) => {
    res.json(await requests.listForCustomer(req.user));
  });

  route('get', '/providers/me/requests', ['provider'], async (req, res) => {
    res.json(await requests.inbox(req.user));
  });
  for (const action of ['accept', 'complete', 'release']) {
    route('post', `/providers/me/requests/:id/${action}`, ['provider'], goodId, validate(noBodySchema), async (req, res) => {
      res.json(await requests[action]({ id: req.params.id, user: req.user, ctx: ctx(req) }));
    });
  }
}
