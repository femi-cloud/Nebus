// Typed client for the Nebus HTTP contract (src/shared/api.ts).
// Retries automatically on network failure and 5xx only (3 attempts), never on 4xx.

import {
  API,
  RETRYABLE_STATUS,
  type ApiError,
  type ErrorCode,
  type HintRequest,
  type HintResponse,
  type JoinResponse,
  type ResultResponse,
  type SegmentRequest,
  type SegmentResponse,
  type ShareResponse,
  type SkyResponse,
  type StartRequest,
  type StartResponse,
} from '../../shared/api';
import type { PlayMode } from '../../shared/types';

// Mock switch -----------------------------------------------------------------
// Inside Reddit (devvit playtest or a real post) the Devvit runtime defines globalThis.devvit:
// calls go to the real server. Anywhere else (plain `vite` in a browser) lib/mock.ts answers.
// Override per load with ?mock=1 or ?mock=0 in the URL.
// TODO(J7): delete mock.ts once every route is live and playtested.
export function insideDevvit(): boolean {
  return (globalThis as { devvit?: unknown }).devvit !== undefined;
}

function readMockFlag(): boolean {
  const fallback = !insideDevvit();
  try {
    const value = new URLSearchParams(window.location.search).get('mock');
    if (value === null) return fallback;
    return value !== '0';
  } catch {
    return fallback;
  }
}

export const USE_MOCK = readMockFlag();

type FetchLike = (path: string, init?: RequestInit) => Promise<Response>;

let fetchImpl: Promise<FetchLike> | null = null;

function getFetch(): Promise<FetchLike> {
  if (!fetchImpl) {
    // Dynamic import keeps the mock out of the main bundle once USE_MOCK is false.
    fetchImpl = USE_MOCK
      ? import('./mock').then((m) => m.mockFetch)
      : Promise.resolve((path: string, init?: RequestInit) =>
          fetch(path, init)
        );
  }
  return fetchImpl;
}

// Errors ----------------------------------------------------------------------

export type ClientErrorCode = ErrorCode | 'NETWORK' | 'BAD_RESPONSE';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;

  constructor(status: number, code: ClientErrorCode, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }

  /** Network failure or 5xx: safe to send the same request again. */
  get retryable(): boolean {
    return (
      this.code === 'NETWORK' ||
      (RETRYABLE_STATUS as readonly number[]).includes(this.status)
    );
  }
}

function isApiError(body: unknown): body is ApiError {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as ApiError).error === 'string' &&
    typeof (body as ApiError).message === 'string'
  );
}

// Transport -------------------------------------------------------------------

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [400, 1200];

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function once<T>(
  doFetch: FetchLike,
  path: string,
  init: RequestInit | undefined
): Promise<T> {
  let res: Response;
  try {
    res = await doFetch(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiRequestError(0, 'NETWORK', 'Network error');
  }

  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    if (isApiError(body))
      throw new ApiRequestError(res.status, body.error, body.message);
    // A bare 404 (no ApiError body) means the route is not deployed on the server yet.
    throw new ApiRequestError(
      res.status,
      'BAD_RESPONSE',
      res.status === 404
        ? `${path.split('?')[0] ?? path} is not live on the server yet.`
        : `HTTP ${res.status}`
    );
  }
  return body as T;
}

interface RequestOptions {
  /** Default true. False for calls that must never run twice (share). */
  retry?: boolean;
  /** Called before each new attempt (2 and 3), e.g. to show "Reconnecting". */
  onRetry?: (attempt: number) => void;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  opts: RequestOptions = {}
): Promise<T> {
  const doFetch = await getFetch();
  const attempts = opts.retry === false ? 1 : MAX_ATTEMPTS;
  let lastError: ApiRequestError | null = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) {
      opts.onRetry?.(attempt);
      await sleep(RETRY_DELAYS_MS[attempt - 2] ?? 1500);
    }
    try {
      return await once<T>(doFetch, path, init);
    } catch (err) {
      const apiErr =
        err instanceof ApiRequestError
          ? err
          : new ApiRequestError(0, 'NETWORK', String(err));
      if (!apiErr.retryable) throw apiErr;
      lastError = apiErr;
    }
  }
  throw lastError ?? new ApiRequestError(0, 'NETWORK', 'Network error');
}

const post = <T>(path: string, body?: unknown, opts?: RequestOptions) =>
  request<T>(
    path,
    {
      method: 'POST',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    opts
  );

// Endpoints -------------------------------------------------------------------

export const api = {
  getSky: () => request<SkyResponse>(API.sky),

  start: (mode: PlayMode) =>
    post<StartResponse>(API.start, { mode } satisfies StartRequest),

  segment: (req: SegmentRequest, onRetry?: (attempt: number) => void) =>
    post<SegmentResponse>(API.segment, req, onRetry ? { onRetry } : {}),

  hint: (req: HintRequest) => post<HintResponse>(API.hint, req),

  result: (mode: PlayMode) =>
    request<ResultResponse>(`${API.result}?mode=${encodeURIComponent(mode)}`),

  share: () => post<ShareResponse>(API.share, undefined, { retry: false }),

  join: () => post<JoinResponse>(API.join),
};
