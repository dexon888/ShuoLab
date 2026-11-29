/**
 * Correcting written and spoken practice answers (play-test fix C4).
 *
 * The rule checks (uses the pattern, uses today's words, long enough) can't
 * tell a right sentence from a wrong one, so the play-testers' 一个照片,
 * 我是美国 and 他得性格 all passed. After the rule checks, the tutor model now
 * lists the real mistakes in an answer and offers a natural version. It is
 * shown as the tutor's view: like all model feedback it never marks
 * progress (SPEC §6), and a correction must quote the learner's own words.
 */
import { z } from "zod";

export const ANSWER_CHECK_FORMAT_NAME = "answer_check";
export const MAX_ANSWER_CORRECTIONS = 4;

export const answerCheckOutputSchema = z
  .object({
    corrections: z
      .array(
        z
          .object({
            original: z.string().trim().min(1).max(200),
            corrected: z.string().trim().min(1).max(200),
            note_en: z.string().trim().max(300).nullable(),
          })
          .strict(),
      )
      .max(MAX_ANSWER_CORRECTIONS),
    natural_version_zh: z.string().trim().max(300).nullable(),
  })
  .strict();
export type AnswerCheckOutput = z.infer<typeof answerCheckOutputSchema>;

/** The same contract as JSON Schema, for providers that enforce a schema while generating. */
export const ANSWER_CHECK_OUTPUT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["corrections", "natural_version_zh"],
  properties: {
    corrections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["original", "corrected", "note_en"],
        properties: {
          original: { type: "string" },
          corrected: { type: "string" },
          note_en: { type: ["string", "null"] },
        },
      },
    },
    natural_version_zh: { type: ["string", "null"] },
  },
} as const;

/** What the learner sees under a checked answer. */
export const answerReviewSchema = z.object({
  corrections: z.array(z.object({ original: z.string(), corrected: z.string(), noteEn: z.string().nullable() })),
  /** The whole answer said naturally, or null when it already is. */
  natural: z.string().nullable(),
  /** True when the local stand-in, not a language model, answered. */
  standIn: z.boolean(),
});
export type AnswerReview = z.infer<typeof answerReviewSchema>;

/** Latin letters in a text: an answer with more of these than Chinese characters is not in Chinese. */
export function latinLetters(text: string): number {
  return (text.match(/[A-Za-zÀ-ɏ]/g) ?? []).length;
}
