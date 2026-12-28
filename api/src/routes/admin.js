import { validate, validateQuery } from '../validators/validate.js';
import {
  approveSchema, rejectSchema, suspendSchema, providerListQuery, auditQuery,
} from '../validators/admin.js';
import { noBodySchema } from '../validators/providerProfile.js';
import { goodId } from '../middleware/goodId.js';

const ctx = (req) => ({ ip: req.ip, requestId: req.id });

export function registerAdminRoutes(route, { providers, auditView }) {
  const admin = ['admin'];

  route('get', '/admin/providers', admin, validateQuery(providerListQuery), async (req, res) => {
    res.json(await providers.list(req.validated));
  });

  route('get', '/admin/providers/:id', admin, goodId, async (req, res) => {
    res.json(await providers.get({ id: req.params.id, admin: req.user, ctx: ctx(req) }));
  });

  route('post', '/admin/providers/:id/approve', admin, goodId, validate(approveSchema), async (req, res) => {
    res.json(await providers.approve({ id: req.params.id, admin: req.user, ctx: ctx(req), method: req.body.method }));
  });

  route('post', '/admin/providers/:id/reject', admin, goodId, validate(rejectSchema), async (req, res) => {
    res.json(await providers.reject({ id: req.params.id, admin: req.user, ctx: ctx(req), reason: req.body.reason }));
  });

  route('post', '/admin/providers/:id/suspend', admin, goodId, validate(suspendSchema), async (req, res) => {
    res.json(await providers.suspend({ id: req.params.id, admin: req.user, ctx: ctx(req), reason: req.body.reason }));
  });

  route('post', '/admin/providers/:id/reinstate', admin, goodId, validate(noBodySchema), async (req, res) => {
    res.json(await providers.reinstate({ id: req.params.id, admin: req.user, ctx: ctx(req) }));
  });

  route('get', '/admin/audit', admin, validateQuery(auditQuery), async (req, res) => {
    res.json(await auditView.list(req.validated));
  });
}
