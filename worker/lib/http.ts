import type { ZodError } from 'zod';

/** Safe, client-facing error. Only `code` and `message` are ever returned; never stack traces. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export const notFound = (what = 'Resource') => new ApiError(404, 'not_found', `${what} not found`);
export const forbidden = () => new ApiError(403, 'forbidden', 'You do not have permission for this action');
export const unauthorized = () => new ApiError(401, 'unauthenticated', 'Please sign in');

export function zodToApiError(err: ZodError): ApiError {
  const issues = err.issues.slice(0, 20).map((i) => ({ field: i.path.join('.'), message: i.message }));
  return new ApiError(400, 'validation_failed', 'Some fields are invalid', issues);
}
