import { isRequestError } from '../../../../api/request';

/** Resolves any request/runtime error into a stable UI or backend key. */
export function requestErrorKey(error: unknown): string {
  if (isRequestError(error)) {
    return error.messageKey || error.message || 'request.failed';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'request.failed';
}
