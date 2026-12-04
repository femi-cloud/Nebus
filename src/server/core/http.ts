import {
  ERROR_STATUS,
  type ApiError,
  type ErrorCode,
} from '../../shared/api.ts';

/**
 * Error response of the contract: ApiError body, status from ERROR_STATUS (invariant 5).
 * Built as a plain Response because ERROR_STATUS is typed as number, which Hono's
 * c.json does not accept as a status without a cast.
 */
export const apiError = (code: ErrorCode, message: string): Response => {
  const body: ApiError = { error: code, message };
  return new Response(JSON.stringify(body), {
    status: ERROR_STATUS[code],
    headers: { 'Content-Type': 'application/json' },
  });
};
