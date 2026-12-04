import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_STATUS, type ErrorCode } from '../../shared/api.ts';
import { apiError } from './http.ts';

const CODES: ErrorCode[] = [
  'NOT_LOGGED_IN',
  'NO_SKY_FOR_POST',
  'NOT_TODAY',
  'ALREADY_PLAYED',
  'RUN_NOT_STARTED',
  'RUN_FINISHED',
  'INVALID_STARS',
  'BAD_SEQ',
  'HINT_ORDER',
  'NOT_FINISHED',
  'ALREADY_SHARED',
  'REDDIT_ERROR',
  'INTERNAL',
];

void test('apiError: every code answers its ERROR_STATUS with an ApiError body', async () => {
  assert.equal(CODES.length, Object.keys(ERROR_STATUS).length);
  for (const code of CODES) {
    const response = apiError(code, `about ${code}`);
    assert.equal(response.status, ERROR_STATUS[code]);
    assert.ok(response.status >= 400);
    assert.equal(response.headers.get('Content-Type'), 'application/json');
    assert.deepEqual(await response.json(), {
      error: code,
      message: `about ${code}`,
    });
  }
});
