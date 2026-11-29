import { describe, expect, it } from "vitest";
import { writingRubric, writingTrend, type RubricScore } from "../../src/shared/measures";
import type { SessionPlan } from "../../src/shared/session";

type RubricPlan = Pick<SessionPlan, "targets" | "grammar" | "durationMinutes">;
const plan = (grammar: string[] = []): RubricPlan =>
  ({
    durationMinutes: 20,
    targets: [
      { hanzi: "周末", role: "new" },
      { hanzi: "公园", role: "review" },
      { hanzi: "散步", role: "stretch" },
    ],
    grammar: grammar.map((name) => ({ name })),
  }) as unknown as RubricPlan;

describe("writing rubric (FR-043)", () => {
  it("scores words, grammar, length and sentences, 0 to 2 each", () => {
    const r = writingRubric(plan(["了"]), "周末我去了公园。天气很好。我很高兴，也很累。");
    expect(r.scores).toEqual({ words: 2, grammar: 2, length: 2, sentences: 2 });
    expect(r).toMatchObject({ total: 8, max: 8, version: "writing-rubric-v1" });
  });

  it("gives partial credit and leaves grammar out when none was planned", () => {
    const r = writingRubric(plan(), "周末很好。我很忙啊。");
    expect(r.scores).toEqual({ words: 1, grammar: null, length: 1, sentences: 1 });
    expect(r.max).toBe(6);
    expect(r.total).toBe(3);
  });

  it("doesn't count a stretch word, or a sentence without two characters", () => {
    const r = writingRubric(plan(["了"]), "散步。好！");
    expect(r.scores.words).toBe(0);
    expect(r.scores.grammar).toBe(0);
    expect(r.scores.sentences).toBe(0);
  });

  it("averages scored answers once there are three", () => {
    const s = (total: number, max: number, grammar: number | null): { rubric: RubricScore; chars: number } => ({
      rubric: { version: "writing-rubric-v1", scores: { words: 0, grammar, length: 0, sentences: 0 }, total, max },
      chars: 20,
    });
    expect(writingTrend([s(8, 8, 2), s(4, 8, 0)])).toBeNull();
    expect(writingTrend([s(8, 8, 2), s(4, 8, 0), s(3, 6, null)])).toEqual({ share: 0.67, chars: 20, grammarShare: 0.5, sample: 3 });
  });
});
