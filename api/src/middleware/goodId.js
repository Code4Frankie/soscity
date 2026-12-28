import { notFound } from '../utils/errors.js';

/** A malformed id is the same 404 as an unknown one. */
export const goodId = (req, res, next) => (/^[a-f0-9]{24}$/.test(req.params.id) ? next() : next(notFound()));
