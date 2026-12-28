import Joi from 'joi';
import { normalisePhone } from '../utils/phone.js';
import { leafCategorySlugs, cities, areaSlugsByCity } from '../config/taxonomy.js';

const NO_MARKUP = /^[^<>]*$/; // plain text only
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const phone = Joi.string().max(20).custom((v, h) => normalisePhone(v) ?? h.error('any.invalid'));

function checkCoverage(list, helpers) {
  for (const c of list) {
    const known = areaSlugsByCity.get(c.city);
    if (c.areas.some((a) => !known.has(a))) return helpers.error('any.invalid');
    if (!c.citywide && c.areas.length === 0) return helpers.error('any.invalid');
  }
  return list;
}

function checkHours(avail, helpers) {
  const byDay = new Map();
  for (const slot of avail.hours) {
    if (slot.open >= slot.close) return helpers.error('any.invalid');
    const list = byDay.get(slot.day) ?? [];
    if (list.some((o) => slot.open < o.close && o.open < slot.close)) return helpers.error('any.invalid'); // overlap
    list.push(slot);
    byDay.set(slot.day, list);
  }
  return avail;
}

const availability = Joi.object({
  is24Hours: Joi.boolean().required(),
  emergencyCallouts: Joi.boolean().default(false),
  hours: Joi.array().items(Joi.object({
    day: Joi.number().integer().min(1).max(7).required(), // 1 = Monday ... 7 = Sunday
    open: Joi.string().pattern(TIME).required(),
    close: Joi.string().pattern(TIME).required(),
  })).max(14).default([]),
}).custom(checkHours).default({ is24Hours: false, emergencyCallouts: false, hours: [] });

/** PUT replaces the whole profile. Only displayName is required to save a draft; completeness is checked on submit. */
export const profileSchema = Joi.object({
  displayName: Joi.string().trim().pattern(/^[\p{L}\p{N}][\p{L}\p{N} &.,'()/-]{1,79}$/u).required(),
  description: Joi.string().trim().max(600).pattern(NO_MARKUP).allow('').default(''),
  categories: Joi.array().items(Joi.string().valid(...leafCategorySlugs)).unique().max(5).default([]),
  coverage: Joi.array().items(Joi.object({
    city: Joi.string().valid(...cities.map((c) => c.slug)).required(),
    citywide: Joi.boolean().default(false),
    areas: Joi.array().items(Joi.string()).unique().max(40).default([]),
  })).unique('city').max(2).custom(checkCoverage).default([]),
  contactPhones: Joi.array().items(phone).max(3).custom((v) => [...new Set(v)]).default([]),
  contactEmail: Joi.string().email().max(254).lowercase(),
  addressLine: Joi.string().trim().max(120).pattern(NO_MARKUP),
  cacNumber: Joi.string().trim().uppercase().pattern(/^(RC|BN|IT)?[ -]?\d{4,9}$/),
  availability,
});

export const noBodySchema = Joi.object({});
