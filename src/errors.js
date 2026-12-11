class MCAPIError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "MCAPIError";
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.url = options.url ?? null;
    this.data = options.data ?? null;
  }
}

module.exports = MCAPIError;
