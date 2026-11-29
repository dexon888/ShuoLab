import { describe, expect, it } from "vitest";
import { analyseRequestSchema, inputLogRequestSchema, sentenceText, sentences, tokenize } from "../../src/shared/bridge";

const vocabulary = new Set(["我们", "今天", "公园", "去", "天气", "很", "好"]);
const known = new Set(["我们", "去", "很", "好"]);

describe("tokenize (FR-042)", () => {
  it("marks known words, new syllabus words, outside characters and other text", () => {
    expect(tokenize("我们今天去公园! OK", vocabulary, known)).toEqual([
      { t: "我们", kind: "known" },
      { t: "今天", kind: "syllabus" },
      { t: "去", kind: "known" },
      { t: "公园", kind: "syllabus" },
      { t: "! OK", kind: "other" },
    ]);
    expect(tokenize("龘很好", vocabulary, known).map((x) => x.kind)).toEqual(["outside", "known", "known"]);
  });

  it("keeps the text exactly when joined", () => {
    const text = "我们今天去公园。天气很好！\nOK 123";
    expect(tokenize(text, vocabulary, known).map((x) => x.t).join("")).toBe(text);
  });
});

describe("sentences", () => {
  it("splits at sentence-ending punctuation and line breaks", () => {
    const s = sentences(tokenize("我们今天去公园。天气很好！\n很好", vocabulary, known));
    expect(s.map(sentenceText)).toEqual(["我们今天去公园。", "天气很好！", "很好"]);
  });

  it("drops runs with no Chinese", () => {
    expect(sentences(tokenize("OK. 123\n很好。", vocabulary, known)).map(sentenceText)).toEqual(["很好。"]);
  });
});

describe("requests", () => {
  it("limits pasted text and checks input log entries", () => {
    expect(analyseRequestSchema.safeParse({ text: "x".repeat(5001) }).success).toBe(false);
    expect(analyseRequestSchema.safeParse({ text: "  " }).success).toBe(false);
    expect(inputLogRequestSchema.safeParse({ kind: "listening", minutes: 30, source: "A podcast" }).success).toBe(true);
    expect(inputLogRequestSchema.safeParse({ kind: "watching", minutes: 30, source: "x" }).success).toBe(false);
    expect(inputLogRequestSchema.safeParse({ kind: "reading", minutes: 0, source: "x" }).success).toBe(false);
    expect(inputLogRequestSchema.safeParse({ kind: "reading", minutes: 5, source: "x", day: "2026-13-01" }).success).toBe(false);
  });
});
