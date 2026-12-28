import { validate, validateQuery } from '../validators/validate.js';
import { complaintListQuery, reportSchema, resolveSchema } from '../validators/complaints.js';
import { goodId } from '../middleware/goodId.js';

const ctx = (req) => ({ ip: req.ip, requestId: req.id });

export function registerComplaintRoutes(route, { complaints, reportLimiter }) {
  route('post', '/providers/:id/report', 'public', reportLimiter, goodId, validate(reportSchema), async (req, res) => {
    res.status(202).json(await complaints.report({ id: req.params.id, input: req.body, ctx: ctx(req) }));
  });
  route('get', '/admin/complaints', ['admin'], validateQuery(complaintListQuery), async (req, res) => {
    res.json(await complaints.list({ filters: req.validated, admin: req.user, ctx: ctx(req) }));
  });
  route('post', '/admin/complaints/:id/resolve', ['admin'], goodId, validate(resolveSchema), async (req, res) => {
    res.json(await complaints.resolve({ id: req.params.id, outcome: req.body.outcome, admin: req.user, ctx: ctx(req) }));
  });
}
