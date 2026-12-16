/** One error shape for the whole API: { errorCode, message }. */
export class AppError extends Error {
  constructor(status, errorCode, message) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

export const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'We could not find what you asked for.');
