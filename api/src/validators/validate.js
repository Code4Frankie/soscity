import { AppError } from '../utils/errors.js';

/** Validates req.body. Unknown fields are rejected. The message names fields, never values. */
export const validate = (schema) => {
  const known = new Set(Object.keys(schema.describe().keys ?? {}));
  return (req, res, next) => {
    const { value, error } = schema.validate(req.body ?? {}, { abortEarly: false, allowUnknown: false });
    if (error) {
      const fields = new Set();
      for (const d of error.details) {
        const top = d.path[0];
        fields.add(known.has(top) ? top : 'unexpected fields');
      }
      return next(new AppError(400, 'VALIDATION_FAILED', `Please check these fields and try again: ${[...fields].join(', ')}.`));
    }
    req.body = value;
    return next();
  };
};

/** Validates the query string. The result is in req.validated (req.query itself is read-only in Express 5). */
export const validateQuery = (schema) => {
  const known = new Set(Object.keys(schema.describe().keys ?? {}));
  return (req, res, next) => {
    const { value, error } = schema.validate(req.query ?? {}, { abortEarly: false, allowUnknown: false });
    if (error) {
      const fields = new Set(error.details.map((d) => (known.has(d.path[0]) ? d.path[0] : 'unexpected fields')));
      return next(new AppError(400, 'VALIDATION_FAILED', `Please check these fields and try again: ${[...fields].join(', ')}.`));
    }
    req.validated = value;
    return next();
  };
};
