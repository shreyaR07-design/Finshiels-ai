import express, { Request, Response } from 'express';
import { SCAM_AWARENESS_VIDEOS } from '../data/scamVideos';
import {
  VideoAvailabilityStatus,
  VideoLibraryProgressSummary,
  VideoUserProgressRecord,
} from '../types';
import {
  db,
  requireSession,
  verifyCsrfIfCookieAuth,
} from './sessionAuth';

export const videoLibraryRouter = express.Router();

db.exec(`
  CREATE TABLE IF NOT EXISTS video_user_progress (
    user_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    watched INTEGER NOT NULL DEFAULT 0,
    watched_at TEXT,
    quiz_score INTEGER,
    quiz_total INTEGER,
    quiz_best_score INTEGER,
    quiz_answers_json TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, video_id)
  );
  CREATE INDEX IF NOT EXISTS idx_video_progress_user ON video_user_progress(user_id);
`);

const VIDEO_MAP = new Map(SCAM_AWARENESS_VIDEOS.map((v) => [v.id, v]));
const ALLOWED_YOUTUBE_IDS = new Set(SCAM_AWARENESS_VIDEOS.map((v) => v.youtubeId));

const availabilityCache = new Map<
  string,
  { checkedAt: number; result: VideoAvailabilityStatus }
>();
const AVAILABILITY_CACHE_TTL_MS = 1000 * 60 * 10;

interface ProgressRow {
  video_id: string;
  watched: number;
  watched_at: string | null;
  quiz_score: number | null;
  quiz_total: number | null;
  quiz_best_score: number | null;
  quiz_answers_json: string | null;
  updated_at: string;
}

function mapProgressRow(row: ProgressRow): VideoUserProgressRecord {
  let quizAnswers: number[] | undefined;
  if (row.quiz_answers_json) {
    try {
      const parsed = JSON.parse(row.quiz_answers_json);
      if (Array.isArray(parsed)) {
        quizAnswers = parsed.filter((x) => typeof x === 'number');
      }
    } catch {
      quizAnswers = undefined;
    }
  }

  return {
    videoId: row.video_id,
    watched: Boolean(row.watched),
    ...(row.watched_at ? { watchedAt: row.watched_at } : {}),
    ...(typeof row.quiz_score === 'number' ? { quizScore: row.quiz_score } : {}),
    ...(typeof row.quiz_total === 'number' ? { quizTotal: row.quiz_total } : {}),
    ...(typeof row.quiz_best_score === 'number'
      ? { quizBestScore: row.quiz_best_score }
      : {}),
    ...(quizAnswers ? { quizAnswers } : {}),
    updatedAt: row.updated_at,
  };
}

function getUserProgressRecords(userId: string): {
  records: VideoUserProgressRecord[];
  summary: VideoLibraryProgressSummary;
} {
  const stmt = db.prepare(`
    SELECT video_id, watched, watched_at, quiz_score, quiz_total, quiz_best_score, quiz_answers_json, updated_at
    FROM video_user_progress
    WHERE user_id = ?
    ORDER BY updated_at DESC
  `);

  const rows = stmt.all(userId) as unknown as ProgressRow[];
  const validRows = rows.filter((r) => VIDEO_MAP.has(r.video_id));
  const records = validRows.map(mapProgressRow);

  let watchedCount = 0;
  let quizzesCompleted = 0;
  let quizzesPassed = 0;
  let percentSum = 0;

  for (const rec of records) {
    if (rec.watched) watchedCount += 1;
    if (
      typeof rec.quizBestScore === 'number' &&
      typeof rec.quizTotal === 'number' &&
      rec.quizTotal > 0
    ) {
      quizzesCompleted += 1;
      const pct = (rec.quizBestScore / rec.quizTotal) * 100;
      percentSum += pct;
      if (pct >= 66) {
        quizzesPassed += 1;
      }
    }
  }

  return {
    records,
    summary: {
      totalVideos: SCAM_AWARENESS_VIDEOS.length,
      watchedCount,
      quizzesCompleted,
      quizzesPassed,
      averageQuizPercent:
        quizzesCompleted > 0 ? Math.round(percentSum / quizzesCompleted) : null,
    },
  };
}

videoLibraryRouter.get('/progress', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  const { records, summary } = getUserProgressRecords(session.userId);
  return res.json({
    userId: session.userId,
    isAuthenticated: session.isAuthenticated,
    records,
    summary,
  });
});

videoLibraryRouter.post('/watch', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({
      error: 'CSRF verification failed for session mutation.',
      code: 'CSRF_FAILED',
    });
  }

  const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
  const watchedFlag =
    typeof req.body?.watched === 'boolean' ? req.body.watched : true;

  if (!VIDEO_MAP.has(videoId)) {
    return res.status(400).json({
      error: 'Unknown or unsupported video identifier.',
      code: 'INVALID_VIDEO_ID',
    });
  }

  const nowIso = new Date().toISOString();
  const watchedInt = watchedFlag ? 1 : 0;
  const watchedAtValue = watchedFlag ? nowIso : null;

  const upsertStmt = db.prepare(`
    INSERT INTO video_user_progress (
      user_id, video_id, watched, watched_at, updated_at
    ) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, video_id) DO UPDATE SET
      watched = excluded.watched,
      watched_at = CASE
        WHEN excluded.watched = 1 THEN COALESCE(video_user_progress.watched_at, excluded.watched_at)
        ELSE NULL
      END,
      updated_at = excluded.updated_at
  `);

  upsertStmt.run(session.userId, videoId, watchedInt, watchedAtValue, nowIso);

  const rowStmt = db.prepare(`
    SELECT video_id, watched, watched_at, quiz_score, quiz_total, quiz_best_score, quiz_answers_json, updated_at
    FROM video_user_progress
    WHERE user_id = ? AND video_id = ?
  `);
  const updatedRow = rowStmt.get(session.userId, videoId) as unknown as ProgressRow;
  const { records, summary } = getUserProgressRecords(session.userId);

  return res.json({
    record: mapProgressRow(updatedRow),
    records,
    summary,
  });
});

videoLibraryRouter.post('/quiz', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({
      error: 'CSRF verification failed for session mutation.',
      code: 'CSRF_FAILED',
    });
  }

  const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
  const video = VIDEO_MAP.get(videoId);
  if (!video) {
    return res.status(400).json({
      error: 'Unknown or unsupported video identifier.',
      code: 'INVALID_VIDEO_ID',
    });
  }

  const rawAnswers = req.body?.answers;
  if (!Array.isArray(rawAnswers) || rawAnswers.length !== video.quiz.length) {
    return res.status(400).json({
      error: `Please answer all ${video.quiz.length} quiz questions before submitting.`,
      code: 'INCOMPLETE_QUIZ',
    });
  }

  const sanitizedAnswers: number[] = [];
  let score = 0;

  for (let i = 0; i < video.quiz.length; i += 1) {
    const chosen = Number(rawAnswers[i]);
    const question = video.quiz[i];
    if (
      !Number.isInteger(chosen) ||
      chosen < 0 ||
      chosen >= question.options.length
    ) {
      return res.status(400).json({
        error: `Invalid answer choice for question ${i + 1}.`,
        code: 'INVALID_QUIZ_ANSWER',
      });
    }
    sanitizedAnswers.push(chosen);
    if (chosen === question.correctIndex) {
      score += 1;
    }
  }

  const quizTotal = video.quiz.length;
  const nowIso = new Date().toISOString();

  const upsertStmt = db.prepare(`
    INSERT INTO video_user_progress (
      user_id, video_id, watched, watched_at, quiz_score, quiz_total, quiz_best_score, quiz_answers_json, updated_at
    ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, video_id) DO UPDATE SET
      watched = 1,
      watched_at = COALESCE(video_user_progress.watched_at, excluded.watched_at),
      quiz_score = excluded.quiz_score,
      quiz_total = excluded.quiz_total,
      quiz_best_score = MAX(COALESCE(video_user_progress.quiz_best_score, 0), excluded.quiz_best_score),
      quiz_answers_json = excluded.quiz_answers_json,
      updated_at = excluded.updated_at
  `);

  upsertStmt.run(
    session.userId,
    videoId,
    nowIso,
    score,
    quizTotal,
    score,
    JSON.stringify(sanitizedAnswers),
    nowIso
  );

  const rowStmt = db.prepare(`
    SELECT video_id, watched, watched_at, quiz_score, quiz_total, quiz_best_score, quiz_answers_json, updated_at
    FROM video_user_progress
    WHERE user_id = ? AND video_id = ?
  `);
  const updatedRow = rowStmt.get(session.userId, videoId) as unknown as ProgressRow;
  const { records, summary } = getUserProgressRecords(session.userId);

  return res.json({
    score,
    total: quizTotal,
    passed: (score / quizTotal) * 100 >= 66,
    record: mapProgressRow(updatedRow),
    records,
    summary,
  });
});

videoLibraryRouter.get('/check/:youtubeId', async (req: Request, res: Response) => {
  const youtubeId = String(req.params.youtubeId || '').trim();

  if (!/^[A-Za-z0-9_-]{11}$/.test(youtubeId) || !ALLOWED_YOUTUBE_IDS.has(youtubeId)) {
    return res.status(400).json({
      youtubeId,
      available: false,
      reason: 'Video identifier is not part of the verified FinShield awareness catalog.',
    } satisfies VideoAvailabilityStatus);
  }

  const bypassCache = req.query.fresh === '1';
  const cached = availabilityCache.get(youtubeId);
  if (!bypassCache && cached && Date.now() - cached.checkedAt < AVAILABILITY_CACHE_TTL_MS) {
    return res.json(cached.result);
  }

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

    const [oembedRes, embedRes] = await Promise.all([
      fetch(oembedUrl, {
        signal: AbortSignal.timeout(5000),
        headers: { Accept: 'application/json' },
      }),
      fetch(`https://www.youtube.com/embed/${youtubeId}`, {
        signal: AbortSignal.timeout(5000),
      }),
    ]);

    if (!oembedRes.ok) {
      const unavailableResult: VideoAvailabilityStatus = {
        youtubeId,
        available: false,
        reason: `Source video unavailable on YouTube (HTTP ${oembedRes.status}). Written safety guide and quiz remain active.`,
      };
      availabilityCache.set(youtubeId, { checkedAt: Date.now(), result: unavailableResult });
      return res.json(unavailableResult);
    }

    const embedHtml = await embedRes.text();
    const embedBlocked =
      !embedRes.ok ||
      embedHtml.includes('Video unavailable') ||
      embedHtml.includes('Playback on other websites has been disabled');

    const meta = (await oembedRes.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    const result: VideoAvailabilityStatus = {
      youtubeId,
      available: !embedBlocked,
      title: typeof meta?.title === 'string' ? meta.title : undefined,
      authorName: typeof meta?.author_name === 'string' ? meta.author_name : undefined,
      thumbnailUrl: typeof meta?.thumbnail_url === 'string' ? meta.thumbnail_url : undefined,
      ...(embedBlocked
        ? {
            reason:
              'Embedded playback is currently restricted or unavailable. Use the direct YouTube link or review the complete written guide below.',
          }
        : {}),
    };

    availabilityCache.set(youtubeId, { checkedAt: Date.now(), result });
    return res.json(result);
  } catch {
    const result: VideoAvailabilityStatus = {
      youtubeId,
      available: false,
      reason:
        'Could not reach YouTube embed verification endpoint right now. Written safety guide and quiz remain active.',
    };
    return res.json(result);
  }
});
