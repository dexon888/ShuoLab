import { describe, expect, it } from "vitest";
import { buildHomophoneDrill, characterUse, componentsOf, parseComponents, syllableTone } from "../../src/shared/characters";
import { SYNTHETIC_COMPONENTS_TEXT } from "../fixtures/synthetic-components";

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe("component data (FR-041)", () => {
  it("reads lines, keeping sound and meaning parts only for sound-and-meaning characters", () => {
    const { records, skipped } = parseComponents(SYNTHETIC_COMPONENTS_TEXT);
    expect(skipped).toBe(1);
    expect(records).toHaveLength(9);
    expect(records[0]).toEqual({
      character: "样",
      pinyin: ["yàng"],
      decomposition: "⿰木羊",
      components: ["木", "羊"],
      radical: "木",
      etymologyType: "pictophonetic",
      hint: "tree",
      phonetic: "羊",
      semantic: "木",
    });
    const sheep = records.find((r) => r.character === "羊");
    expect(sheep?.components).toEqual([]);
    expect(sheep?.phonetic).toBeNull();
    expect(records.find((r) => r.character === "同")?.etymologyType).toBeNull();
  });

  it("lists a decomposition's parts without operators or unknowns", () => {
    expect(componentsOf("⿰木羊")).toEqual(["木", "羊"]);
    expect(componentsOf("⿱⿰木木？")).toEqual(["木"]);
    expect(componentsOf("？")).toEqual([]);
  });

  it("splits a marked syllable into letters and tone, keeping ü", () => {
    expect(syllableTone("lǜ")).toEqual({ base: "lü", tone: 4 });
    expect(syllableTone("lù")).toEqual({ base: "lu", tone: 4 });
    expect(syllableTone("mā")).toEqual({ base: "ma", tone: 1 });
    expect(syllableTone("ma")).toEqual({ base: "ma", tone: 5 });
  });

  it("counts the words using each character, with the earliest band", () => {
    const use = characterUse([
      { hanzi: "学生", band: "2" },
      { hanzi: "学习", band: "1" },
      { hanzi: "学学", band: "3" },
    ]);
    expect(use.get("学")).toEqual({ words: 3, band: "1" });
    expect(use.get("生")).toEqual({ words: 1, band: "2" });
  });
});

describe("homophone drill", () => {
  const readings = new Map([
    ["在", ["zài"]],
    ["再", ["zài"]],
    ["载", ["zài", "zǎi"]],
    ["仔", ["zǎi"]],
    ["家", ["jiā"]],
    ["加", ["jiā"]],
  ]);
  const pool = [...readings.keys()];

  it("blanks a character and offers characters that sound the same, same tone first", () => {
    const qs = buildHomophoneDrill([{ hanzi: "在家", pinyin: "zài jiā" }], readings, pool, seeded(1));
    expect(qs).toHaveLength(1);
    const q = qs[0];
    expect(q?.word).toBe("在家");
    expect(q?.options).toContain(q?.answer);
    expect(new Set(q?.options).size).toBe(q?.options.length);
    if (q?.answer === "在") expect(q.options.sort()).toEqual(["仔", "再", "在", "载"].sort());
  });

  it("is the same for the same seed and asks a character once", () => {
    const words = [
      { hanzi: "在家", pinyin: null },
      { hanzi: "再见", pinyin: null },
    ];
    expect(buildHomophoneDrill(words, readings, pool, seeded(7))).toEqual(buildHomophoneDrill(words, readings, pool, seeded(7)));
    const answers = buildHomophoneDrill(words, readings, pool, seeded(3)).map((q) => q.answer);
    expect(new Set(answers).size).toBe(answers.length);
  });

  it("skips characters with fewer than two sound-alikes", () => {
    expect(buildHomophoneDrill([{ hanzi: "家", pinyin: "jiā" }], readings, pool, seeded(1))).toEqual([]);
  });
});
