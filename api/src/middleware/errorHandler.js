import { AppError, notFound } from '../utils/errors.js';

export const notFoundHandler = (req, res, next) => next(notFound());

export function errorHandler(logger) {
  return (err, req, res, next) => {
    let status = 500;
    let errorCode = 'INTERNAL_ERROR';
    let message = 'Something went wrong on our side. Please try again shortly.';

    if (err instanceof AppError) {
      ({ status, errorCode, message } = err);
    } else if (err?.type === 'entity.parse.failed') {
      status = 400; errorCode = 'BAD_REQUEST'; message = 'We could not read what you sent. Please check it and try again.';
    } else if (err?.type === 'entity.too.large') {
      status = 413; errorCode = 'REQUEST_TOO_LARGE'; message = 'What you sent is too large.';
    }

    // Log the code and request id only: error text can echo user input.
    logger.error('request_failed', { requestId: req.id, errorCode, status });
    res.status(status).json({ errorCode, message });
  };
}
