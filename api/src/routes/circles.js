import { validate } from '../validators/validate.js';
import {
  alertSchema, createCircleSchema, inviteCodeSchema, joinCircleSchema, leaderSchema, positionSchema, removeMemberSchema, respondSchema,
} from '../validators/circles.js';
import { noBodySchema } from '../validators/providerProfile.js';
import { goodId } from '../middleware/goodId.js';

const who = (req) => ({ user: req.user, ctx: { ip: req.ip, requestId: req.id } });

/** BangaSOS. Everything needs a signed-in customer, and every answer is limited to circles that person is in. */
export function registerCircleRoutes(route, { circles }) {
  const customer = ['customer'];

  route('get', '/me/circles', customer, async (req, res) => { res.json(await circles.overview(req.user)); });
  route('post', '/me/circles', customer, validate(createCircleSchema), async (req, res) => {
    res.status(201).json(await circles.create({ ...who(req), input: req.body }));
  });
  route('post', '/me/circles/join', customer, validate(joinCircleSchema), async (req, res) => {
    res.json(await circles.join({ ...who(req), input: req.body }));
  });
  route('post', '/me/circles/preview', customer, validate(inviteCodeSchema), async (req, res) => {
    res.json(await circles.preview({ code: req.body.code }));
  });
  route('post', '/me/check-in', customer, validate(noBodySchema), async (req, res) => { res.json(await circles.checkIn(who(req))); });

  route('post', '/me/alert', customer, validate(alertSchema), async (req, res) => {
    res.json(await circles.raise({ ...who(req), input: req.body }));
  });
  route('put', '/me/alert/position', customer, validate(positionSchema), async (req, res) => {
    res.json(await circles.move({ user: req.user, position: req.body.position }));
  });
  route('post', '/me/alert/safe', customer, validate(noBodySchema), async (req, res) => { res.json(await circles.safe(who(req))); });
  route('post', '/circle-alerts/:id/respond', customer, goodId, validate(respondSchema), async (req, res) => {
    res.json(await circles.respond({ ...who(req), id: req.params.id, response: req.body.response }));
  });

  route('post', '/me/circles/:id/invite', customer, goodId, validate(noBodySchema), async (req, res) => {
    res.json(await circles.invite({ ...who(req), id: req.params.id }));
  });
  route('post', '/me/circles/:id/remove', customer, goodId, validate(removeMemberSchema), async (req, res) => {
    res.json(await circles.remove({ ...who(req), id: req.params.id, memberId: req.body.memberId }));
  });
  for (const answer of ['approve', 'decline']) {
    route('post', `/me/circles/:id/${answer}`, customer, goodId, validate(removeMemberSchema), async (req, res) => {
      res.json(await circles[answer]({ ...who(req), id: req.params.id, memberId: req.body.memberId }));
    });
  }
  route('post', '/me/circles/:id/leaders', customer, goodId, validate(leaderSchema), async (req, res) => {
    res.json(await circles.setLeader({ ...who(req), id: req.params.id, ...req.body }));
  });
  route('post', '/me/circles/:id/leave', customer, goodId, validate(noBodySchema), async (req, res) => {
    res.json(await circles.leave({ ...who(req), id: req.params.id }));
  });
}
