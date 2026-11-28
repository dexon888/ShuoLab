import type { D1Database } from "@cloudflare/workers-types";
import {
  NARRATION_PROMPTS,
  RETELL_ROUNDS,
  fluencyMeasures,
  meanMeasures,
  type FluencyAttempt,
  type FluencyAttemptRequest,
  type FluencySummary,
} from "../../shared/fluency";
import { ApiError } from "../validation/errors";

/** Narrations in each half of the trend. */
export const TREND_SIZE = 5;
/** Fewer than this in a half gives no mean for it. */
export const TREND_MIN = 3;

interface Row {
  id: string;
  kind: "retell" | "narration";
  task_id: string;
  round: number | null;
  source: string;
  limit_seconds: number;
  transcript: string;
  characters: number;
  speaking_seconds: number;
  chars_per_minute: number;
  mean_length_of_run: number;
  pauses_per_minute: number;
  long_pauses: number;
  first_try: number;
  attempted_at: string;
}

function toAttempt(r: Row): FluencyAttempt {
  return {
    id: r.id,
    kind: r.kind,
    taskId: r.task_id,
    round: r.round,
    source: r.source,
    limitSeconds: r.limit_seconds,
    transcript: r.transcript,
    measures: {
      characters: r.characters,
      speakingSeconds: r.speaking_seconds,
      charsPerMinute: r.chars_per_minute,
      meanLengthOfRun: r.mean_length_of_run,
      pausesPerMinute: r.pauses_per_minute,
      longPauses: r.long_pauses,
    },
    firstTry: r.first_try === 1,
    attemptedAt: r.attempted_at,
  };
}

/** Stores one attempt; the measures are worked out here from the word timings. */
export async function recordFluency(d1: D1Database, body: FluencyAttemptRequest, now: Date = new Date()): Promise<FluencyAttempt> {
  if (body.kind === "narration") {
    if (body.round !== null) throw new ApiError("BAD_REQUEST", "A narration has no round.");
    if (!NARRATION_PROMPTS.some((p) => p.id === body.source)) throw new ApiError("BAD_REQUEST", "Unknown narration prompt.");
  } else {
    if (body.round === null) throw new ApiError("BAD_REQUEST", "A retelling round needs its number.");
    if (body.limitSeconds !== RETELL_ROUNDS[body.round - 1]) throw new ApiError("BAD_REQUEST", "That round has a different time limit.");
  }
  const m = fluencyMeasures(body.words);
  const seen = body.kind === "narration" ? await d1.prepare("SELECT 1 FROM fluency_attempts WHERE kind = 'narration' AND source = ?1 LIMIT 1").bind(body.source).first() : null;
  const id = crypto.randomUUID();
  await d1
    .prepare(
      `INSERT INTO fluency_attempts (id, kind, task_id, round, source, limit_seconds, transcript, words_json, characters, speaking_seconds, chars_per_minute, mean_length_of_run, pauses_per_minute, long_pauses, first_try, audio_seconds, attempted_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)`,
    )
    .bind(
      id,
      body.kind,
      body.taskId,
      body.round,
      body.source,
      body.limitSeconds,
      body.transcript,
      JSON.stringify(body.words),
      m.characters,
      m.speakingSeconds,
      m.charsPerMinute,
      m.meanLengthOfRun,
      m.pausesPerMinute,
      m.longPauses,
      body.kind === "narration" && !seen ? 1 : 0,
      body.audioSeconds,
      now.toISOString(),
    )
    .run();
  const row = await d1.prepare("SELECT * FROM fluency_attempts WHERE id = ?1").bind(id).first<Row>();
  return toAttempt(row as Row);
}

/**
 * Recent attempts and the narration trend. Only narrations on prompts new at
 * the time count, so rehearsed answers don't inflate it (SPEC §5.6).
 */
export async function fluencySummary(d1: D1Database): Promise<FluencySummary> {
  const attempts = (await d1.prepare("SELECT * FROM fluency_attempts ORDER BY attempted_at DESC, id DESC LIMIT 30").all<Row>()).results.map(toAttempt);
  const firsts = (
    await d1
      .prepare("SELECT * FROM fluency_attempts WHERE kind = 'narration' AND first_try = 1 AND characters > 0 ORDER BY attempted_at DESC, id DESC LIMIT ?1")
      .bind(TREND_SIZE * 2)
      .all<Row>()
  ).results.map(toAttempt);
  const recent = firsts.slice(0, TREND_SIZE);
  const earlier = firsts.slice(TREND_SIZE);
  const used = new Set(
    (await d1.prepare("SELECT DISTINCT source FROM fluency_attempts WHERE kind = 'narration'").all<{ source: string }>()).results.map((r) => r.source),
  );
  return {
    attempts,
    recent: recent.length >= TREND_MIN ? meanMeasures(recent.map((a) => a.measures)) : null,
    earlier: earlier.length >= TREND_MIN ? meanMeasures(earlier.map((a) => a.measures)) : null,
    trendSample: { recent: recent.length, earlier: earlier.length },
    unseenPrompts: NARRATION_PROMPTS.filter((p) => !used.has(p.id)).map((p) => p.id),
  };
}
