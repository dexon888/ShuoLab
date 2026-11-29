/**
 * Measurement fixes (SPEC §17 Phase 7, FR-043): vocabulary size over time,
 * and a stated rubric for the written task, each with its sample. The rubric
 * scores form only (today's words, the grammar pattern, length, sentences),
 * by rule and without a model; it can't judge correctness and says so.
 */
import { z } from "zod";
import { grammarMarkers, usesGrammar, wordsUsed } from "./lesson";
import type { SessionPlan } from "./session";
import { countHan } from "./tutor";

export const WRITING_RUBRIC_VERSION = "writing-rubric-v1";

/** Each dimension scores 0, 1 or 2. */
export const RUBRIC_DIMENSIONS = ["words", "grammar", "length", "sentences"] as const;
export type RubricDimension = (typeof RUBRIC_DIMENSIONS)[number];

export const RUBRIC_LABELS: Readonly<Record<RubricDimension, string>> = {
  words: "Today's words: 2 for two or more (or all, if fewer), 1 for one",
  grammar: "Grammar pattern: 2 when a planned pattern is used",
  length: "Length: 2 at the task's minimum, 1 at half of it",
  sentences: "Sentences: 2 for three or more, 1 for two",
};

export const rubricScoreSchema = z.object({
  version: z.literal(WRITING_RUBRIC_VERSION),
  /** Scores per dimension; grammar is null when the session planned no pattern. */
  scores: z.object({ words: z.number().int(), grammar: z.number().int().nullable(), length: z.number().int(), sentences: z.number().int() }),
  total: z.number().int(),
  max: z.number().int(),
});
export type RubricScore = z.infer<typeof rubricScoreSchema>;

/** Scores one written answer against its session's plan. Pure. */
export function writingRubric(plan: Pick<SessionPlan, "targets" | "grammar" | "durationMinutes">, answer: string): RubricScore {
  const words = plan.targets.filter((t) => t.role !== "stretch").map((t) => t.hanzi);
  const used = wordsUsed(answer, words).length;
  const need = Math.min(2, words.length);
  const wordsScore = need === 0 ? 2 : used >= need ? 2 : used >= 1 ? 1 : 0;
  const grammar = plan.grammar.length === 0 ? null : plan.grammar.some((g) => usesGrammar(answer, grammarMarkers(g.name))) ? 2 : 0;
  const min = plan.durationMinutes <= 20 ? 15 : 25;
  const chars = countHan(answer);
  const length = chars >= min ? 2 : chars >= min / 2 ? 1 : 0;
  const sentenceCount = answer
    .split(/[。！？!?]+/u)
    .filter((s) => countHan(s) >= 2).length;
  const sentences = sentenceCount >= 3 ? 2 : sentenceCount === 2 ? 1 : 0;
  const total = wordsScore + (grammar ?? 0) + length + sentences;
  return { version: WRITING_RUBRIC_VERSION, scores: { words: wordsScore, grammar, length, sentences }, total, max: grammar === null ? 6 : 8 };
}

// --- API ------------------------------------------------------------------------------

const writingTrendSchema = z.object({
  /** Mean of total ÷ max, 0 to 1. */
  share: z.number().min(0).max(1),
  /** Mean Chinese characters written. */
  chars: z.number().nonnegative(),
  /** Share of tasks that used a planned pattern, among those that planned one; null if none did. */
  grammarShare: z.number().min(0).max(1).nullable(),
  sample: z.number().int().positive(),
});
export type WritingTrend = z.infer<typeof writingTrendSchema>;

export const measuresSchema = z.object({
  vocabulary: z.object({
    /** Distinct syllabus words recalled at least once in reading, by the end of each of the last 12 weeks. */
    weeks: z.array(z.object({ weekEnd: z.string(), recalled: z.number().int().nonnegative() })),
    /** Placement estimates: a separate, test-based measure. */
    placements: z.array(z.object({ at: z.string(), estimatedWords: z.number().int(), sampleSize: z.number().int() })),
  }),
  writing: z.object({
    rubricVersion: z.literal(WRITING_RUBRIC_VERSION),
    tasks: z.number().int().nonnegative(),
    /** The last 5 written tasks, and the 5 before; null with fewer than 3. */
    recent: writingTrendSchema.nullable(),
    earlier: writingTrendSchema.nullable(),
  }),
});
export type Measures = z.infer<typeof measuresSchema>;

export const TREND_SIZE = 5;
export const TREND_MIN = 3;

/** The mean of several scored answers. */
export function writingTrend(list: readonly { rubric: RubricScore; chars: number }[]): WritingTrend | null {
  if (list.length < TREND_MIN) return null;
  const withGrammar = list.filter((x) => x.rubric.scores.grammar !== null);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    share: round(list.reduce((n, x) => n + x.rubric.total / x.rubric.max, 0) / list.length),
    chars: Math.round(list.reduce((n, x) => n + x.chars, 0) / list.length),
    grammarShare: withGrammar.length === 0 ? null : round(withGrammar.filter((x) => x.rubric.scores.grammar === 2).length / withGrammar.length),
    sample: list.length,
  };
}
