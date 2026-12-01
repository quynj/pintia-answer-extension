export class PintiaApiError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'PintiaApiError';
  }
}

export function isPintiaPermissionDenied(error: unknown): error is PintiaApiError {
  return error instanceof PintiaApiError && error.code === 'PERMISSION_DENIED';
}
