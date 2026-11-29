import type { D1Database } from "@cloudflare/workers-types";
import {
  ANSWER_CHECK_FORMAT_NAME,
  ANSWER_CHECK_OUTPUT_JSON_SCHEMA,
  MAX_ANSWER_CORRECTIONS,
  answerCheckOutputSchema,
  type AnswerReview,
} from "../../shared/answer-check";
import { fitOutput } from "../../shared/model-output";
import type { SessionPlan } from "../../shared/session";
import { countHan } from "../../shared/tutor";
import { ProviderError, type TutorProvider } from "../providers/types";
import { LISTENING_OPERATION, assertWithinBudget, assertWithinRate, recordUsage } from "./usage";

/** What the model is told: real errors only, quoted exactly, most important first. */
export function buildAnswerCheckInstructions(plan: Pick<SessionPlan, "targetBand">, task: { zh: string; en: string }): string {
  return [
    `You check one short answer written by a learner of Mandarin${plan.targetBand ? ` who studies at HSK ${plan.targetBand}` : ""}.`,
    `They were asked: ${task.en} (${task.zh})`,
    "",
    "- List only real errors: grammar, word order, measure words, aspect (了, 过, 着), complements, a wrong word, a character typed as the wrong homophone (在/再, 的/得/地, 做/作, 已/以), or a register that doesn't fit.",
    "- Don't correct what is already natural, don't add content, and don't comment on the task.",
    `- At most ${MAX_ANSWER_CORRECTIONS}, most important first. Put the learner's own words in \`original\`, exactly as written and as short as possible; the fix in \`corrected\`; one short English sentence naming the rule in \`note_en\`.`,
    "- If the answer has no errors, give an empty list.",
    "- natural_version_zh: the whole answer as a native speaker would say it at this learner's level, or null when it already reads naturally.",
    "- If the answer isn't in Chinese, give no corrections and put a Chinese version in natural_version_zh.",
    "Reply with JSON only, in the required shape.",
  ].join("\n");
}

/**
 * Asks the tutor for the mistakes in one answer. Best effort: any limit,
 * failure or unusable reply gives null, and the answer is saved without a
 * review. Corrections that don't quote the learner's own words are dropped.
 */
export async function reviewAnswer(
  d1: D1Database,
  provider: TutorProvider | undefined,
  session: { id: string; plan: SessionPlan },
  task: { zh: string; en: string },
  answer: string,
  now: Date = new Date(),
): Promise<AnswerReview | null> {
  if (!provider || countHan(answer) < 2) return null;
  try {
    await assertWithinRate(d1, now);
    await assertWithinBudget(d1, provider.paid, now);
  } catch {
    return null;
  }
  let text: string | null;
  try {
    const result = await provider.generate({
      instructions: buildAnswerCheckInstructions(session.plan, task),
      messages: [{ role: "user", content: answer }],
      format: { name: ANSWER_CHECK_FORMAT_NAME, schema: ANSWER_CHECK_OUTPUT_JSON_SCHEMA, maxOutputTokens: 500, timeoutMs: 20_000 },
      context: { targets: [], colloquial: [], turnIndex: 0, attempt: 1, learnerText: [answer] },
    });
    text = result.text;
    const parsed = (() => {
      try {
        return answerCheckOutputSchema.safeParse(
          fitOutput(JSON.parse(text ?? "null"), { fields: { corrections: { list: MAX_ANSWER_CORRECTIONS, each: { fields: { note_en: { text: 300 } } } }, natural_version_zh: { text: 300 } } }),
        );
      } catch {
        return null;
      }
    })();
    await recordUsage(
      d1,
      { provider: provider.vendor, operation: LISTENING_OPERATION, model: provider.model, usage: result.usage, estimatedUsd: provider.estimateUsd(result.usage), status: parsed?.success ? "ok" : "invalid", sessionId: session.id },
      now,
    );
    if (!parsed?.success) return null;
    const corrections = parsed.data.corrections
      .filter((c) => answer.includes(c.original) && c.original !== c.corrected)
      .map((c) => ({ original: c.original, corrected: c.corrected, noteEn: c.note_en }));
    const natural = parsed.data.natural_version_zh && parsed.data.natural_version_zh !== answer.trim() ? parsed.data.natural_version_zh : null;
    return { corrections, natural, standIn: provider.mock };
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    await recordUsage(d1, { provider: provider.vendor, operation: LISTENING_OPERATION, model: provider.model, usage: { tokensIn: 0, tokensOut: 0 }, estimatedUsd: 0, status: "error", sessionId: session.id }, now);
    return null;
  }
}
