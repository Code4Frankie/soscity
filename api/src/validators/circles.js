import Joi from 'joi';

const name = Joi.string().trim().min(1).max(40).pattern(/^[^<>]*$/).required();
const position = Joi.object({
  lat: Joi.number().min(-90).max(90).required(), lng: Joi.number().min(-180).max(180).required(),
});

const code = Joi.string().pattern(/^[A-Za-z0-9_-]{43}$/).required();
const memberId = Joi.string().pattern(/^[a-f0-9]{24}$/).required();
export const createCircleSchema = Joi.object({ name, yourName: name, kind: Joi.string().valid('circle', 'cluster').default('circle') });
export const joinCircleSchema = Joi.object({ code, yourName: name });
export const inviteCodeSchema = Joi.object({ code });
export const removeMemberSchema = Joi.object({ memberId });
export const leaderSchema = Joi.object({ memberId, leader: Joi.boolean().required() });
export const alertSchema = Joi.object({ note: Joi.string().trim().max(200).pattern(/^[^<>]*$/).allow('').default(''), position });
export const positionSchema = Joi.object({ position: position.required() });
export const respondSchema = Joi.object({ response: Joi.string().valid('seen', 'coming', 'called').required() });
