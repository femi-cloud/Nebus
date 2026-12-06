// Game state of the full game view: sky data, run, segment queue with seq + retry,
// hints, finale and result. Components stay presentational and read from this hook.

import { useCallback, useEffect, useRef, useState } from 'react';
import { canRunAsUser, showLoginPrompt, showToast } from '@devvit/web/client';
import {
  toEdge,
  type ResultResponse,
  type SegmentResponse,
  type SkyResponse,
} from '../../shared/api';
import type { Edge, PlayMode, RunState, StarId } from '../../shared/types';
import { ApiRequestError, api, insideDevvit } from '../lib/api';
import type { MissFlash, PendingSegment } from '../lib/drawSky';
import { edgeKey } from '../lib/geometry';
import {
  playFinale,
  playLine,
  playNearMiss,
  saveSoundPreference,
  soundPreference,
  unlockAudio,
  vibrate,
} from '../lib/sound';
import {
  FINALE_STEP_MS,
  MISS_FADE_MS,
  NEAR_MISS_FADE_MS,
  SPAM_MISSES,
  SPAM_WINDOW_MS,
  STUCK_AFTER_MISSES,
  STUCK_AFTER_MS,
  VEIL_MS,
} from '../lib/theme';
import {
  hasSeenTutorialLocally,
  markTutorialSeenLocally,
} from '../lib/tutorial';
import { useReducedMotion } from './useNow';

export type Phase =
  'loading' | 'error' | 'tutorial' | 'play' | 'finale' | 'timeup' | 'result';

/** Time limit of a Blitz run (practice only, never ranked). */
export const BLITZ_MS = 90_000;

/** ok: all good. retrying: automatic retry in progress. lost: gave up, waiting for the player. */
export type Connection = 'ok' | 'retrying' | 'lost';

interface QueueItem {
  key: string;
  edge: Edge;
  /** Assigned when first sent, then kept for every retry (server dedupes on seq). */
  seq: number | null;
  failed: boolean;
}

function messageFor(err: unknown): string {
  if (err instanceof ApiRequestError) {
    if (err.code === 'NO_SKY_FOR_POST')
      return 'No sky is linked to this post yet.';
    if (err.code === 'NETWORK') return 'Can’t reach the sky right now.';
    return err.message || 'Something went wrong.';
  }
  return 'Something went wrong.';
}

function toast(text: string): void {
  try {
    showToast(text);
  } catch {
    // Outside Reddit (mock dev), toasts are not available.
  }
}

/**
 * Asks Reddit whether the app may act as the player (comment, subscribe), showing the
 * consent sheet if needed. Must run from the click that triggered the action.
 * Outside Reddit, or on clients without the feature, the answer is yes.
 */
async function consentToActAsUser(event?: Event): Promise<boolean> {
  if (!event || !insideDevvit()) return true;
  try {
    return await canRunAsUser(event);
  } catch {
    return true;
  }
}

function promptLogin(): void {
  try {
    showLoginPrompt();
  } catch {
    toast('Log in to play');
  }
}

export function useSky() {
  const reducedMotion = useReducedMotion();

  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<SkyResponse | null>(null);
  const [mode, setMode] = useState<PlayMode>('ranked');
  const [run, setRun] = useState<RunState | null>(null);
  const [pending, setPending] = useState<PendingSegment[]>([]);
  const [missFlashes, setMissFlashes] = useState<MissFlash[]>([]);
  const [result, setResult] = useState<ResultResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>('ok');
  const [clockOffset, setClockOffset] = useState(0);
  const [tutorialDone, setTutorialDone] = useState(false);
  const [finaleAt, setFinaleAt] = useState<number | null>(null);
  const [busy, setBusy] = useState<'hint' | 'share' | 'join' | null>(null);
  /** Practice run with a 90 s limit. Client-side rule: the server sees a normal practice run. */
  const [blitz, setBlitz] = useState(false);
  const [soundOn, setSoundOn] = useState(() =>
    soundPreference(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
  );
  /**
   * Reddit refused to subscribe the player (REDDIT_ERROR). Before App Review this is the
   * case for everyone but the app owner: the Result screen then points to Reddit's own
   * Join button instead.
   */
  const [joinBlocked, setJoinBlocked] = useState(false);
  /**
   * Anti-spam: after SPAM_MISSES quick misses the sky clouds over for VEIL_MS. Pure UX,
   * no effect on the score: it breaks the rhythm of random tracing.
   */
  const [veiled, setVeiled] = useState(false);
  /** Progress key for which the "stuck" delay elapsed (see `stuck` below). */
  const [stuckKey, setStuckKey] = useState<string | null>(null);

  // Mirrors for async callbacks (never read during render).
  const dataRef = useRef<SkyResponse | null>(null);
  const modeRef = useRef<PlayMode>('ranked');
  const runRef = useRef<RunState | null>(null);
  const seqRef = useRef(0);
  const queueRef = useRef<QueueItem[]>([]);
  const sendingRef = useRef(false);
  const startRef = useRef<Promise<boolean> | null>(null);
  const missIdRef = useRef(0);
  /** performance.now() of recent misses, for the anti-spam veil. */
  const recentMissesRef = useRef<number[]>([]);
  const veiledRef = useRef(false);
  /** Bumped whenever the run is reset, so in-flight responses of an old run are ignored. */
  const genRef = useRef(0);
  const reducedRef = useRef(reducedMotion);
  const soundRef = useRef(soundOn);
  const noticeTimer = useRef<number | null>(null);
  /** A hint request is in flight: a double tap must not ask for two reveals. */
  const busyHintRef = useRef(false);

  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const flashNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3200);
  }, []);

  const applyRun = useCallback((next: RunState | null) => {
    const cur = runRef.current;
    let value = next;
    // Hints and segments answer in any order: a late response of the same run must not
    // roll back found edges (a revealed line is one too), hints, misses or the win.
    if (
      next &&
      cur &&
      next.mode === cur.mode &&
      next.startedAt === cur.startedAt
    ) {
      const base = next.lastSeq >= cur.lastSeq ? next : cur;
      const other = base === next ? cur : next;
      const keys = new Set(base.foundEdges.map(edgeKey));
      const foundEdges = [
        ...base.foundEdges,
        ...other.foundEdges.filter((e) => !keys.has(edgeKey(e))),
      ];
      const won =
        base.status === 'won' ? base : other.status === 'won' ? other : null;
      value = {
        ...base,
        foundEdges,
        hints: next.hints.length > cur.hints.length ? next.hints : cur.hints,
        misses: Math.max(next.misses, cur.misses),
        status: won ? 'won' : base.status,
        finishedAt: won ? won.finishedAt : base.finishedAt,
      };
    }
    runRef.current = value;
    setRun(value);
  }, []);

  const setPlayMode = useCallback((m: PlayMode) => {
    modeRef.current = m;
    setMode(m);
  }, []);

  const syncPending = useCallback(() => {
    setPending(
      queueRef.current.map((q) => ({
        key: q.key,
        edge: q.edge,
        status: q.failed ? 'failed' : 'pending',
      }))
    );
  }, []);

  const clearQueue = useCallback(() => {
    genRef.current += 1;
    queueRef.current = [];
    setPending([]);
  }, []);

  const openResult = useCallback(async (m: PlayMode) => {
    try {
      const res = await api.result(m);
      setResult(res);
      setPhase('result');
    } catch (err) {
      setError(messageFor(err));
      setPhase('error');
    }
  }, []);

  const applySky = useCallback(
    async (res: SkyResponse) => {
      dataRef.current = res;
      setData(res);
      setClockOffset(res.serverNow - Date.now());
      clearQueue();
      startRef.current = null;
      setResult(null);
      setFinaleAt(null);
      setConnection('ok');
      setBlitz(false);

      const m: PlayMode = res.isToday ? 'ranked' : 'practice';
      setPlayMode(m);

      // Already played today: open straight on the result.
      if (m === 'ranked' && res.rankedRun?.status === 'won') {
        applyRun(res.rankedRun);
        seqRef.current = res.rankedRun.lastSeq;
        await openResult('ranked');
        return;
      }

      // Demo post opened again after a win: start a fresh practice run (the server
      // replaces the old one on the first touch), so the Demo Tour can be filmed again.
      // A demo run still in progress resumes below, like any other run.

      const saved = m === 'ranked' ? res.rankedRun : res.practiceRun;
      // (on a demo post, a won practice run is not resumable: a new take starts)
      const resumable = saved && saved.status === 'playing' ? saved : null;
      applyRun(resumable);
      seqRef.current = resumable?.lastSeq ?? 0;
      // First visit: short tutorial sky before the real one. Never on a demo post: the
      // Demo Tour does that job.
      const firstVisit =
        !res.demo &&
        !resumable &&
        !res.user?.seenTutorial &&
        !hasSeenTutorialLocally();
      setPhase(firstVisit ? 'tutorial' : 'play');
    },
    [applyRun, clearQueue, openResult, setPlayMode]
  );

  const onLoadError = useCallback((err: unknown) => {
    setError(messageFor(err));
    setPhase('error');
  }, []);

  const load = useCallback(
    () => api.getSky().then(applySky, onLoadError),
    [applySky, onLoadError]
  );

  useEffect(() => {
    void api.getSky().then(applySky, onLoadError);
  }, [applySky, onLoadError]);

  const reload = useCallback(() => {
    setPhase('loading');
    setError(null);
    void load();
  }, [load]);

  /** Reaction to a non-recoverable API error during play. */
  const handleApiError = useCallback(
    (err: unknown) => {
      if (!(err instanceof ApiRequestError)) {
        flashNotice('Something went wrong.');
        return;
      }
      if (err.retryable) {
        setConnection('lost');
        return;
      }
      switch (err.code) {
        case 'NOT_LOGGED_IN':
          promptLogin();
          return;
        case 'ALREADY_PLAYED':
        case 'NOT_TODAY':
        case 'RUN_FINISHED':
        case 'RUN_NOT_STARTED':
        case 'BAD_SEQ':
        case 'HINT_ORDER':
        case 'NOT_FINISHED':
          // Client and server disagree: resync from the server state.
          void load();
          return;
        default:
          flashNotice(err.message || 'Something went wrong.');
      }
    },
    [flashNotice, load]
  );

  const ensureStarted = useCallback((): Promise<boolean> => {
    if (runRef.current?.status === 'playing') return Promise.resolve(true);
    if (!startRef.current) {
      startRef.current = api.start(modeRef.current).then(
        (res) => {
          setClockOffset(res.serverNow - Date.now());
          applyRun(res.run);
          seqRef.current = res.run.lastSeq;
          return res.run.status === 'playing';
        },
        (err: unknown) => {
          startRef.current = null;
          handleApiError(err);
          return false;
        }
      );
    }
    return startRef.current;
  }, [applyRun, handleApiError]);

  const finish = useCallback(() => {
    const edges = runRef.current?.foundEdges.length ?? 0;
    setFinaleAt(performance.now());
    setPhase('finale');
    if (soundRef.current) playFinale();
    vibrate([20, 60, 20, 60, 40]);
    const wait = reducedRef.current ? 400 : edges * FINALE_STEP_MS + 1600;
    window.setTimeout(() => void openResult(modeRef.current), wait);
  }, [openResult]);

  const onSegmentResult = useCallback(
    (res: SegmentResponse) => {
      if (res.result === 'valid') {
        vibrate(12);
        if (soundRef.current) playLine(res.run.foundEdges.length - 1);
        setTutorialDone(true);
      } else if (res.result === 'miss') {
        const near = res.nearMiss === true;
        const id = ++missIdRef.current;
        setMissFlashes((list) => [
          ...list,
          { id, edge: res.edge, at: performance.now(), near },
        ]);
        window.setTimeout(
          () => setMissFlashes((list) => list.filter((m) => m.id !== id)),
          (near ? NEAR_MISS_FADE_MS : MISS_FADE_MS) + 50
        );
        if (near) {
          if (soundRef.current) playNearMiss();
          flashNotice('Close: one of those two stars is in the figure');
        }
        // Several misses in a few seconds: random tracing. Cloud the sky briefly.
        const now = performance.now();
        const recent = [
          ...recentMissesRef.current.filter((t) => now - t < SPAM_WINDOW_MS),
          now,
        ];
        recentMissesRef.current = recent;
        if (recent.length >= SPAM_MISSES && !veiledRef.current) {
          recentMissesRef.current = [];
          veiledRef.current = true;
          setVeiled(true);
          window.setTimeout(() => {
            veiledRef.current = false;
            setVeiled(false);
          }, VEIL_MS);
        }
      }
    },
    [flashNotice]
  );

  /** Sends queued segments one by one, in seq order. */
  const pump = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    try {
      if (!(await ensureStarted())) {
        clearQueue();
        return;
      }
      for (;;) {
        const head = queueRef.current[0];
        if (!head || head.failed) break;
        const seq = head.seq ?? seqRef.current + 1;
        const item: QueueItem = { ...head, seq };
        queueRef.current = [item, ...queueRef.current.slice(1)];
        const gen = genRef.current;
        try {
          const res = await api.segment(
            { mode: modeRef.current, seq, a: item.edge[0], b: item.edge[1] },
            () => setConnection('retrying')
          );
          if (gen !== genRef.current) break; // the run was reset meanwhile
          setConnection('ok');
          seqRef.current = Math.max(seqRef.current, seq);
          queueRef.current = queueRef.current.slice(1);
          applyRun(res.run);
          onSegmentResult(res);
          if (res.run.status === 'won') {
            clearQueue();
            finish();
            break;
          }
          syncPending();
        } catch (err) {
          if (gen !== genRef.current) break;
          if (err instanceof ApiRequestError && err.retryable) {
            // Keep the item (same seq) at the head until the player retries.
            queueRef.current = [
              { ...item, failed: true },
              ...queueRef.current.slice(1),
            ];
            syncPending();
            setConnection('lost');
          } else {
            clearQueue();
            handleApiError(err);
          }
          break;
        }
      }
    } finally {
      sendingRef.current = false;
    }
  }, [
    applyRun,
    clearQueue,
    ensureStarted,
    finish,
    handleApiError,
    onSegmentResult,
    syncPending,
  ]);

  /** First and every touch on the sky. Starts the run (server timer) on the first one. */
  const touch = useCallback(() => {
    const d = dataRef.current;
    if (!d) return;
    if (!d.user) {
      promptLogin();
      return;
    }
    if (soundRef.current) unlockAudio();
    void ensureStarted();
  }, [ensureStarted]);

  const toggleSound = useCallback(() => {
    const next = !soundRef.current;
    soundRef.current = next;
    setSoundOn(next);
    saveSoundPreference(next);
    if (next) unlockAudio();
  }, []);

  const submitSegment = useCallback(
    (a: StarId, b: StarId) => {
      if (!dataRef.current?.user) {
        promptLogin();
        return;
      }
      if (runRef.current?.status === 'won') return;
      // A drag released during the veil is dropped: no request, no miss.
      if (veiledRef.current) return;
      const edge = toEdge(a, b);
      const key = edgeKey(edge);
      // Already found: no request, no penalty.
      if (runRef.current?.foundEdges.some((e) => edgeKey(e) === key)) return;
      if (queueRef.current.some((q) => q.key === key)) return;
      queueRef.current = [
        ...queueRef.current,
        { key, edge, seq: null, failed: false },
      ];
      syncPending();
      void pump();
    },
    [pump, syncPending]
  );

  const retryConnection = useCallback(() => {
    queueRef.current = queueRef.current.map((q) => ({ ...q, failed: false }));
    setConnection('ok');
    syncPending();
    void pump();
  }, [pump, syncPending]);

  /**
   * Hint 1 lights a quarter, hint 2 makes a figure star pulse, then every further tap
   * reveals one line of the figure (level 3), so nobody stays stuck. A revealed line
   * arrives already found, and may complete the figure.
   */
  const requestHint = useCallback(async () => {
    const r = runRef.current;
    if (!r || r.status !== 'playing' || busyHintRef.current) return;
    busyHintRef.current = true;
    setBusy('hint');
    const gen = genRef.current;
    try {
      const count = r.hints.length;
      const level = count === 0 ? 1 : count === 1 ? 2 : 3;
      const res = await api.hint(
        level === 3
          ? { mode: modeRef.current, level, index: count }
          : { mode: modeRef.current, level }
      );
      if (gen !== genRef.current) return; // the run was reset meanwhile
      applyRun(res.run);
      if (res.hint.level === 3) {
        vibrate(12);
        if (soundRef.current) playLine(res.run.foundEdges.length - 1);
        flashNotice('One line of the figure, revealed');
        if (res.run.status === 'won') {
          clearQueue();
          finish();
        }
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      busyHintRef.current = false;
      setBusy(null);
    }
  }, [applyRun, clearQueue, finish, flashNotice, handleApiError]);

  const finishTutorial = useCallback(() => {
    markTutorialSeenLocally();
    setPhase('play');
  }, []);

  /** Fresh practice run (no score, streak or stats), with or without the Blitz limit. */
  const startPractice = useCallback(
    (withBlitz: boolean) => {
      setBlitz(withBlitz);
      setPlayMode('practice');
      clearQueue();
      setMissFlashes([]);
      startRef.current = null;
      seqRef.current = 0;
      runRef.current = null;
      setRun(null);
      setResult(null);
      setFinaleAt(null);
      setConnection('ok');
      setPhase('play');
    },
    [clearQueue, setPlayMode]
  );

  const replay = useCallback(() => startPractice(false), [startPractice]);
  const startBlitz = useCallback(() => startPractice(true), [startPractice]);

  // Blitz: when the time is up, the run is over. In-flight segments are ignored.
  const blitzDeadline =
    blitz && run?.status === 'playing' && run.startedAt !== null
      ? run.startedAt + BLITZ_MS
      : null;
  useEffect(() => {
    if (blitzDeadline === null || phase !== 'play') return;
    const left = blitzDeadline - (Date.now() + clockOffset);
    const id = window.setTimeout(
      () => {
        clearQueue();
        setPhase('timeup');
      },
      Math.max(0, left)
    );
    return () => window.clearTimeout(id);
  }, [blitzDeadline, clearQueue, clockOffset, phase]);

  const share = useCallback(
    async (event?: Event) => {
      // Demo post: never post anything.
      if (dataRef.current?.demo) {
        flashNotice('Demo: not posted');
        return;
      }
      if (!(await consentToActAsUser(event))) {
        flashNotice('Allow Nebus to comment for you, then share again.');
        return;
      }
      setBusy('share');
      try {
        await api.share();
        setResult((r) => (r ? { ...r, shared: true } : r));
        toast('Result shared in the comments');
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === 'ALREADY_SHARED') {
          setResult((r) => (r ? { ...r, shared: true } : r));
        } else if (
          err instanceof ApiRequestError &&
          err.code === 'NOT_LOGGED_IN'
        ) {
          promptLogin();
        } else {
          flashNotice('Could not post the comment. Try again.');
        }
      } finally {
        setBusy(null);
      }
    },
    [flashNotice]
  );

  const join = useCallback(
    async (event?: Event) => {
      if (!(await consentToActAsUser(event))) {
        flashNotice('Allow Nebus to join for you, then try again.');
        return;
      }
      setBusy('join');
      try {
        await api.join();
        setResult((r) => (r ? { ...r, showJoin: false } : r));
        toast('Joined. See you under tomorrow’s sky');
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === 'NOT_LOGGED_IN') {
          promptLogin();
        } else if (
          err instanceof ApiRequestError &&
          err.code === 'REDDIT_ERROR'
        ) {
          setJoinBlocked(true);
        } else {
          flashNotice('Could not join right now. Try again.');
        }
      } finally {
        setBusy(null);
      }
    },
    [flashNotice]
  );

  const foundEdges = run?.foundEdges ?? [];
  const user = data?.user ?? null;

  // Stuck: no new line (nor hint) for STUCK_AFTER_MS, or STUCK_AFTER_MISSES misses
  // since the last progress, while playing. The key changes on every progress, so a new
  // count starts and the nudge stops by itself. After hint 2 the nudge points to the
  // line reveal, so it never runs out.
  const progressKey =
    phase === 'play' && run?.status === 'playing'
      ? `${run.startedAt}:${run.foundEdges.length}:${run.hints.length}`
      : null;
  useEffect(() => {
    if (progressKey === null) return;
    const id = window.setTimeout(
      () => setStuckKey(progressKey),
      STUCK_AFTER_MS
    );
    return () => window.clearTimeout(id);
  }, [progressKey]);
  // Misses at the last progress (adjusted during render when the key changes).
  const [missBase, setMissBase] = useState<{
    key: string | null;
    misses: number;
  }>({ key: null, misses: 0 });
  if (missBase.key !== progressKey) {
    setMissBase({ key: progressKey, misses: run?.misses ?? 0 });
  }
  const missesSinceProgress =
    missBase.key === progressKey ? (run?.misses ?? 0) - missBase.misses : 0;
  const stuck =
    progressKey !== null &&
    (stuckKey === progressKey || missesSinceProgress >= STUCK_AFTER_MISSES);

  return {
    phase,
    error,
    notice,
    connection,
    busy,
    data,
    sky: data?.sky ?? null,
    user,
    isToday: data?.isToday ?? true,
    mode,
    run,
    foundEdges,
    totalEdges: run?.totalEdges ?? data?.sky.shape.edgeCount ?? 0,
    misses: run?.misses ?? 0,
    hints: run?.hints ?? [],
    pending,
    missFlashes,
    finaleAt,
    result,
    clockOffset,
    reducedMotion,
    blitz,
    soundOn,
    stuck,
    joinBlocked,
    veiled,
    /** Solution of a demo post (Demo Tour), null everywhere else. */
    demo: data?.demo ?? null,
    showTutorial:
      !data?.demo &&
      phase === 'play' &&
      !tutorialDone &&
      !user?.seenTutorial &&
      foundEdges.length === 0,
    actions: {
      touch,
      submitSegment,
      requestHint,
      retryConnection,
      replay,
      startBlitz,
      finishTutorial,
      share,
      join,
      reload,
      toggleSound,
    },
  };
}

export type SkyGame = ReturnType<typeof useSky>;
