import { describe, expect, it } from "vitest";
import { parseListeningOutput } from "../../src/server/services/listening-prompt";
import { fitOutput } from "../../src/shared/model-output";

describe("fitting model output to the app's limits", () => {
  it("trims text with an ellipsis, or plainly for exact quotes", () => {
    expect(fitOutput("  abcdef  ", { text: 4 })).toBe("abc…");
    expect(fitOutput("我们今天去公园", { text: 4, plain: true })).toBe("我们今天");
    expect(fitOutput("短", { text: 4 })).toBe("短");
  });

  it("cuts lists and fits their items and fields, leaving unexpected types alone", () => {
    const fit = { fields: { a: { list: 2, each: { text: 3 } }, b: { text: 2 } } } as const;
    expect(fitOutput({ a: ["xxxx", "yy", "zz"], b: 5, c: "kept" }, fit)).toEqual({ a: ["xx…", "yy"], b: 5, c: "kept" });
    expect(fitOutput(null, fit)).toBeNull();
    expect(fitOutput("text", { list: 2 })).toBe("text");
  });
});

describe("listening output with a little too much", () => {
  const line = (zh: string, speaker: "A" | "B") => ({ speaker, zh, pinyin: "p".repeat(450), en: "e" });
  const question = { question_en: "What?", options_en: ["one", "two", "three", "four"], answer_index: 1 };

  it("keeps an exchange whose pinyin runs long, with extra lines and a fourth option trimmed", () => {
    const lines = Array.from({ length: 10 }, (_, i) => line(i % 2 ? "我很好。" : "你好吗？", i % 2 ? "B" : "A"));
    const parsed = parseListeningOutput(JSON.stringify({ lines, questions: [question, question, question, question] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.output.lines).toHaveLength(8);
    expect(parsed.output.questions).toHaveLength(3);
    expect(parsed.output.questions[0]?.options_en).toEqual(["one", "two", "three"]);
  });

  it("still rejects an answer that pointed at a dropped option", () => {
    const lines = Array.from({ length: 4 }, (_, i) => line("你好吗？", i % 2 ? "B" : "A"));
    expect(parseListeningOutput(JSON.stringify({ lines, questions: [{ ...question, answer_index: 3 }, question] })).ok).toBe(false);
  });
});
