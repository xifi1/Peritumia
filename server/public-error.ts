// Mark only messages written by the application, never third-party diagnostics.
export class PublicError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
