import { describe, expect, it } from "vitest";
import { fakeTimedWords, NARRATION_PROMPTS, fluencyAttemptRequestSchema, fluencyMeasures, meanMeasures, parseTimedWords, type TimedWord } from "../../src/shared/fluency";

const w = (text: string, offsetMs: number, durationMs: number): TimedWord => ({ text, offsetMs, durationMs });

describe("fluencyMeasures (FR-040)", () => {
  it("counts characters, pauses and runs from word timings", () => {
    // 我们 | 今天 (gap 300 ms: a pause) | 去 (gap 100 ms) | 公园 (gap 1.2 s: a long pause)
    const m = fluencyMeasures([w("我们", 1000, 400), w("今天", 1700, 400), w("去", 2200, 200), w("公园", 3600, 400)]);
    expect(m.characters).toBe(7);
    expect(m.speakingSeconds).toBe(3);
    expect(m.charsPerMinute).toBe(140);
    expect(m.longPauses).toBe(1);
    // Two pauses make three runs.
    expect(m.meanLengthOfRun).toBe(2.3);
    expect(m.pausesPerMinute).toBe(40);
  });

  it("leaves out silence before the first word, and non-Chinese words", () => {
    const m = fluencyMeasures([w("OK", 9000, 300), w("好", 9300, 300)]);
    expect(m.characters).toBe(1);
    expect(m.speakingSeconds).toBe(0.6);
    expect(m.pausesPerMinute).toBe(0);
  });

  it("is all zero when nothing Chinese was said", () => {
    expect(fluencyMeasures([])).toEqual({ characters: 0, speakingSeconds: 0, charsPerMinute: 0, meanLengthOfRun: 0, pausesPerMinute: 0, longPauses: 0 });
    expect(fluencyMeasures([w("hello", 0, 500)]).characters).toBe(0);
  });

  it("handles words out of order and overlapping", () => {
    const m = fluencyMeasures([w("好", 1000, 300), w("你", 500, 600)]);
    expect(m.characters).toBe(2);
    expect(m.pausesPerMinute).toBe(0);
  });

  it("measures the stand-in's timings as intended", () => {
    const m = fluencyMeasures(fakeTimedWords("我今天很好，你呢？"));
    expect(m.characters).toBe(7);
    // One comma pause inside; the final question mark is after the last word.
    expect(m.meanLengthOfRun).toBe(3.5);
  });

  it("averages measures", () => {
    const a = fluencyMeasures([w("我", 0, 250), w("好", 300, 250)]);
    const b = fluencyMeasures([w("我", 0, 250), w("好", 1300, 250)]);
    expect(meanMeasures([a, b])?.characters).toBe(2);
    expect(meanMeasures([])).toBeNull();
  });
});

describe("parseTimedWords", () => {
  it("reads Azure's word offsets in ticks", () => {
    const json = JSON.stringify({ NBest: [{ Words: [{ Word: "你好", Offset: 5_000_000, Duration: 4_000_000 }, { Word: "", Offset: 1, Duration: 1 }, { Word: "吗" }] }] });
    expect(parseTimedWords(json)).toEqual([{ text: "你好", offsetMs: 500, durationMs: 400 }]);
    expect(parseTimedWords("{")).toEqual([]);
    expect(parseTimedWords(null)).toEqual([]);
  });
});

describe("prompts and requests", () => {
  it("has unique prompt ids, each with Chinese and English", () => {
    expect(new Set(NARRATION_PROMPTS.map((p) => p.id)).size).toBe(NARRATION_PROMPTS.length);
    for (const p of NARRATION_PROMPTS) expect(p.zh && p.en).toBeTruthy();
  });

  it("has no field for audio", () => {
    const body = { kind: "narration", taskId: crypto.randomUUID(), round: null, source: "morning", limitSeconds: 60, transcript: "", words: [], audioSeconds: 1 };
    expect(fluencyAttemptRequestSchema.safeParse(body).success).toBe(true);
    expect(fluencyAttemptRequestSchema.safeParse({ ...body, audio: "x" }).success).toBe(false);
  });
});
