import { AppError } from '../utils/errors.js';

// Data SOSemergency never collects (see constraints.md). Keys are compared with
// case, underscores, dashes and spaces removed.
const FORBIDDEN = new Set([
  'nin', 'bvn', 'nationalid', 'nationalidnumber', 'passport', 'passportnumber',
  'driverlicense', 'driverslicense', 'driverlicence', 'driverslicence',
  'cardnumber', 'cvv', 'cvc', 'accountnumber', 'diagnosis', 'medicalrecord',
  'healthrecord', 'locationhistory',
]);

const normalise = (key) => key.toLowerCase().replace(/[^a-z0-9]/g, '');

export function findForbiddenFields(value, path = '', found = []) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => findForbiddenFields(item, `${path}[${i}]`, found));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const here = path ? `${path}.${key}` : key;
      if (FORBIDDEN.has(normalise(key))) found.push(here);
      findForbiddenFields(child, here, found);
    }
  }
  return found;
}

export function rejectForbiddenFields(req, res, next) {
  if (findForbiddenFields(req.body).length) {
    return next(new AppError(
      400,
      'FIELD_NOT_ACCEPTED',
      'We do not collect some of the information you sent. Please remove it and try again.',
    ));
  }
  return next();
}
