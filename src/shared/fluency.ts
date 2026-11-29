/**
 * Speaking fluency tasks (SPEC §17 Phase 7, FR-040): retelling the same
 * content in shrinking time (the 4/3/2 shape, scaled down) and timed
 * narration on a prompt not seen before. Measures come from Azure's word
 * timings: speech rate, mean length of run between pauses, and pauses.
 * They describe fluency, not accuracy, and are never an HSK result.
 */
import { z } from "zod";

/** A silence at least this long between words is a pause (a common research threshold). */
export const PAUSE_MS = 250;
/** A pause at least this long is a long pause: the search for a word, usually. */
export const LONG_PAUSE_MS = 1000;
/** Retelling rounds, each shorter than the last (4/3/2 minutes, scaled for a solo learner). */
export const RETELL_ROUNDS = [120, 90, 60] as const;
/** Narration lengths the learner can choose. */
export const NARRATION_SECONDS = [60, 90, 120] as const;
/** Continuous recognition never runs longer than this. */
export const MAX_FLUENCY_SECONDS = 120;

const HAN = /\p{Script=Han}/u;

export const timedWordSchema = z.object({
  text: z.string().max(40),
  offsetMs: z.number().min(0),
  durationMs: z.number().min(0),
});
export type TimedWord = z.infer<typeof timedWordSchema>;

/** Azure reports offsets and durations in 100-nanosecond ticks. */
const TICKS_PER_MS = 10_000;

/** Reads the words and their timings from one recognized phrase's detailed JSON. */
export function parseTimedWords(json: string | null | undefined): TimedWord[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as { NBest?: { Words?: { Word?: string; Offset?: number; Duration?: number }[] }[] };
    return (parsed.NBest?.[0]?.Words ?? [])
      .filter((w) => typeof w.Word === "string" && w.Word !== "" && typeof w.Offset === "number" && typeof w.Duration === "number")
      .map((w) => ({ text: (w.Word as string).slice(0, 40), offsetMs: (w.Offset as number) / TICKS_PER_MS, durationMs: (w.Duration as number) / TICKS_PER_MS }));
  } catch {
    return [];
  }
}

export const fluencyMeasuresSchema = z.object({
  /** Han characters said (a character is one syllable). */
  characters: z.number().int().nonnegative(),
  /** From the first word to the last, in seconds: silence before and after is left out. */
  speakingSeconds: z.number().nonnegative(),
  /** Characters per minute over the speaking time, pauses included. */
  charsPerMinute: z.number().nonnegative(),
  /** Mean characters between pauses. */
  meanLengthOfRun: z.number().nonnegative(),
  /** Pauses of PAUSE_MS or more, per minute of speaking time. */
  pausesPerMinute: z.number().nonnegative(),
  /** Pauses of LONG_PAUSE_MS or more. */
  longPauses: z.number().int().nonnegative(),
});
export type FluencyMeasures = z.infer<typeof fluencyMeasuresSchema>;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Fluency measures from timed words. Pure. Words without a Han character don't count as characters. */
export function fluencyMeasures(words: readonly TimedWord[]): FluencyMeasures {
  const sorted = [...words].sort((a, b) => a.offsetMs - b.offsetMs);
  const chars = (w: TimedWord) => [...w.text].filter((c) => HAN.test(c)).length;
  const characters = sorted.reduce((n, w) => n + chars(w), 0);
  if (sorted.length === 0 || characters === 0) {
    return { characters: 0, speakingSeconds: 0, charsPerMinute: 0, meanLengthOfRun: 0, pausesPerMinute: 0, longPauses: 0 };
  }
  const first = sorted[0] as TimedWord;
  const end = Math.max(...sorted.map((w) => w.offsetMs + w.durationMs));
  const speakingMs = Math.max(1, end - first.offsetMs);
  let pauses = 0;
  let longPauses = 0;
  let reach = first.offsetMs + first.durationMs;
  for (const w of sorted.slice(1)) {
    const gap = w.offsetMs - reach;
    if (gap >= PAUSE_MS) pauses += 1;
    if (gap >= LONG_PAUSE_MS) longPauses += 1;
    reach = Math.max(reach, w.offsetMs + w.durationMs);
  }
  const minutes = speakingMs / 60_000;
  return {
    characters,
    speakingSeconds: round1(speakingMs / 1000),
    charsPerMinute: Math.round(characters / minutes),
    meanLengthOfRun: round1(characters / (pauses + 1)),
    pausesPerMinute: round1(pauses / minutes),
    longPauses,
  };
}

/** Stand-in timings for a text (tests and the local stand-in engine): 280 ms a character, and a 600 ms pause after punctuation. */
export function fakeTimedWords(text: string): TimedWord[] {
  const words: TimedWord[] = [];
  let at = 400;
  for (const c of text) {
    if (/\p{Script=Han}/u.test(c)) {
      words.push({ text: c, offsetMs: at, durationMs: 250 });
      at += 280;
    } else if (/\p{P}/u.test(c)) {
      at += 600;
    }
  }
  return words;
}

// --- Prompts -------------------------------------------------------------------------

export interface NarrationPrompt {
  id: string;
  en: string;
  zh: string;
}

/**
 * Written for ShuoLab, not HSK content. Everyday subjects a learner can talk
 * about from early on; each is new the first time, which is when it counts
 * toward the trend (SPEC §5.6: fluency is measured on unseen prompts).
 */
export const NARRATION_PROMPTS: readonly NarrationPrompt[] = [
  { id: "morning", en: "Describe what you did this morning.", zh: "说说你今天早上做了什么。" },
  { id: "family", en: "Talk about your family.", zh: "说说你的家人。" },
  { id: "weekend", en: "What did you do last weekend?", zh: "上个周末你做了什么？" },
  { id: "home", en: "Describe where you live.", zh: "说说你住的地方。" },
  { id: "food", en: "Talk about a food you like and when you eat it.", zh: "说说你喜欢的一种菜，你什么时候吃。" },
  { id: "work", en: "Describe your work or studies.", zh: "说说你的工作或者学习。" },
  { id: "friend", en: "Describe a good friend.", zh: "说说你的一个好朋友。" },
  { id: "trip", en: "Talk about a trip you took or want to take.", zh: "说说你去过或者想去的一个地方。" },
  { id: "hobby", en: "What do you like doing in your free time?", zh: "你有空的时候喜欢做什么？" },
  { id: "day", en: "Describe a normal day for you.", zh: "说说你平常的一天。" },
  { id: "learning", en: "Why are you learning Chinese, and how is it going?", zh: "你为什么学中文？学得怎么样？" },
  { id: "plan", en: "What are your plans for next week?", zh: "下个星期你有什么计划？" },
];

// --- API ------------------------------------------------------------------------------

export const FLUENCY_KINDS = ["retell", "narration"] as const;
export type FluencyKind = (typeof FLUENCY_KINDS)[number];

export const fluencyAttemptRequestSchema = z
  .object({
    kind: z.enum(FLUENCY_KINDS),
    /** Retelling: the three rounds share one id. Narration: a fresh id. */
    taskId: z.uuid(),
    round: z.number().int().min(1).max(RETELL_ROUNDS.length).nullable(),
    /** Narration: a prompt id. Retelling: what was retold, e.g. "story:<id>". */
    source: z.string().min(1).max(80),
    limitSeconds: z.number().int().min(10).max(MAX_FLUENCY_SECONDS),
    transcript: z.string().max(2000),
    words: z.array(timedWordSchema).max(800),
    audioSeconds: z.number().min(0).max(MAX_FLUENCY_SECONDS + 10),
  })
  .strict();
export type FluencyAttemptRequest = z.infer<typeof fluencyAttemptRequestSchema>;

export const fluencyAttemptSchema = z.object({
  id: z.string(),
  kind: z.enum(FLUENCY_KINDS),
  taskId: z.string(),
  round: z.number().int().nullable(),
  source: z.string(),
  limitSeconds: z.number().int(),
  transcript: z.string(),
  measures: fluencyMeasuresSchema,
  /** Narration only: the first time this prompt was answered, so it counts toward the trend. */
  firstTry: z.boolean(),
  attemptedAt: z.string(),
});
export type FluencyAttempt = z.infer<typeof fluencyAttemptSchema>;

export const fluencySummarySchema = z.object({
  attempts: z.array(fluencyAttemptSchema),
  /** Narrations on prompts new at the time: the last 5, and the 5 before. Null with fewer than 3. */
  recent: fluencyMeasuresSchema.nullable(),
  earlier: fluencyMeasuresSchema.nullable(),
  trendSample: z.object({ recent: z.number().int(), earlier: z.number().int() }),
  /** Prompts not answered yet, in order. */
  unseenPrompts: z.array(z.string()),
});
export type FluencySummary = z.infer<typeof fluencySummarySchema>;

/** The mean of several attempts' measures. */
export function meanMeasures(list: readonly FluencyMeasures[]): FluencyMeasures | null {
  if (list.length === 0) return null;
  const m = (k: keyof FluencyMeasures) => list.reduce((n, x) => n + x[k], 0) / list.length;
  return {
    characters: Math.round(m("characters")),
    speakingSeconds: round1(m("speakingSeconds")),
    charsPerMinute: Math.round(m("charsPerMinute")),
    meanLengthOfRun: round1(m("meanLengthOfRun")),
    pausesPerMinute: round1(m("pausesPerMinute")),
    longPauses: Math.round(m("longPauses")),
  };
}
