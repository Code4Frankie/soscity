import { validate, validateQuery } from '../validators/validate.js';
import { listingSchema, listingListQuery } from '../validators/directory.js';
import { noBodySchema } from '../validators/providerProfile.js';
import { goodId } from '../middleware/goodId.js';

const who = (req) => ({ admin: req.user, ctx: { ip: req.ip, requestId: req.id } });

export function registerListingRoutes(route, { listings }) {
  const admin = ['admin'];

  route('get', '/admin/listings', admin, validateQuery(listingListQuery), async (req, res) => {
    res.json(await listings.list(req.validated));
  });
  route('post', '/admin/listings', admin, validate(listingSchema), async (req, res) => {
    res.status(201).json(await listings.create({ input: req.body, ...who(req) }));
  });
  route('put', '/admin/listings/:id', admin, goodId, validate(listingSchema), async (req, res) => {
    res.json(await listings.update({ id: req.params.id, input: req.body, ...who(req) }));
  });
  route('post', '/admin/listings/:id/hide', admin, goodId, validate(noBodySchema), async (req, res) => {
    res.json(await listings.hide({ id: req.params.id, ...who(req) }));
  });
  route('post', '/admin/listings/:id/show', admin, goodId, validate(noBodySchema), async (req, res) => {
    res.json(await listings.show({ id: req.params.id, ...who(req) }));
  });
}
