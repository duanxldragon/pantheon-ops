/** Canonical error key returned when the SSH host key mismatches the pinned one. */
export const HOST_KEY_MISMATCH_ERROR_KEY = 'business.cmdb.collect.sshHostKeyMismatch';

/** Detects the canonical host-key mismatch error on a request failure. */
export function isHostKeyMismatchError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { message?: unknown; messageKey?: unknown };
  return (
    candidate.messageKey === HOST_KEY_MISMATCH_ERROR_KEY ||
    candidate.message === HOST_KEY_MISMATCH_ERROR_KEY
  );
}
