import { validate } from '../validators/validate.js';
import { profileSchema, noBodySchema } from '../validators/providerProfile.js';

const ctx = (req) => ({ ip: req.ip, requestId: req.id });

export function registerProviderProfileRoutes(route, { profiles }) {
  route('get', '/providers/me/profile', ['provider'], async (req, res) => {
    res.json(await profiles.getOwn(req.user.id));
  });

  route('put', '/providers/me/profile', ['provider'], validate(profileSchema), async (req, res) => {
    res.json(await profiles.saveOwn({ user: req.user, input: req.body, ctx: ctx(req) }));
  });

  route('post', '/providers/me/profile/submit', ['provider'], validate(noBodySchema), async (req, res) => {
    res.json(await profiles.submit({ user: req.user, ctx: ctx(req) }));
  });
}
