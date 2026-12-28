export class DaoError extends Error {
  /** @param {string} message @param {number} [status] HTTP-style status @param {any} [details] */
  constructor(message, status = 500, details = null) {
    super(message);
    this.name = 'DaoError';
    this.status = status;
    this.details = details;
  }
}
