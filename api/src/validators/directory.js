import Joi from 'joi';
import { leafCategorySlugs, cities, areaSlugsByCity } from '../config/taxonomy.js';
import { profileSchema } from './providerProfile.js';
import { normalisePhone } from '../utils/phone.js';

const CURSOR = /^[a-f0-9]{24}$/;
export const category = Joi.string().valid(...leafCategorySlugs);
export const city = Joi.string().valid(...cities.map((c) => c.slug));

/** An area only means something inside its own city. */
export const areaInCity = (value, helpers) => (value.area && !areaSlugsByCity.get(value.city)?.has(value.area)
  ? helpers.error('any.invalid', undefined, helpers.state.localize([...helpers.state.path, 'area'])) : value);

export const searchQuery = Joi.object({
  category, city, area: Joi.string().max(40),
  openNow: Joi.boolean().default(false),
  is24Hours: Joi.boolean().default(false),
  limit: Joi.number().integer().min(1).max(50).default(20),
  cursor: Joi.string().pattern(CURSOR),
}).with('area', 'city').custom(areaInCity);

// Agencies publish short codes (112) and landlines as well as mobiles.
const publicNumber = Joi.string().max(20).custom((v, h) => {
  const s = v.replace(/[\s()-]/g, '');
  if (/^\d{3,6}$/.test(s) || /^0[1-9]\d{6,9}$/.test(s)) return normalisePhone(s) ?? s;
  return normalisePhone(v) ?? h.error('any.invalid');
});

/** Same rules as a provider profile, but complete from the start: a listing goes live as soon as it is saved. */
export const listingSchema = profileSchema.fork(['cacNumber'], (s) => s.forbidden()).keys({
  contactPhones: Joi.array().items(publicNumber).min(1).max(3).required(),
  categories: Joi.array().items(category).unique().min(1).max(5).required(),
  coverage: profileSchema.extract('coverage').min(1).required(),
});
export const listingListQuery = Joi.object({
  limit: Joi.number().integer().min(1).max(50).default(50),
  cursor: Joi.string().pattern(/^\d{10,15}\.[a-f0-9]{24}$/),
});
