import { isRequestError } from '../../../api/request';

export function isMissingDetail(error: unknown, messageKey?: string) {
  return isRequestError(error) &&
    (error.status === 404 || error.code === 404 || Boolean(messageKey && error.messageKey === messageKey));
}
