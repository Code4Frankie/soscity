import Joi from 'joi';
import { normalisePhone } from '../utils/phone.js';
import { areaInCity, category, city } from './directory.js';

const plainText = (max) => Joi.string().trim().max(max).pattern(/^[^<>]*$/);

export const createRequestSchema = Joi.object({
  category: category.required(),
  city: city.required(),
  area: Joi.string().max(40).required(),
  phone: Joi.string().max(20).custom((v, h) => normalisePhone(v) ?? h.error('any.invalid')).required(),
  name: plainText(60),
  landmark: plainText(120),
  details: plainText(300).allow('').default(''),
  position: Joi.object({ lat: Joi.number().min(-90).max(90).required(), lng: Joi.number().min(-180).max(180).required() }),
  providerId: Joi.string().pattern(/^[a-f0-9]{24}$/),
}).custom(areaInCity);

export const trackSchema = Joi.object({ token: Joi.string().pattern(/^[A-Za-z0-9_-]{43}$/).required() });
