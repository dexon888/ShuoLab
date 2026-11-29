/**
 * The character system (SPEC §17 Phase 7, FR-041): what a character is made
 * of, which characters share its sound part, which sound the same, and how
 * many syllabus words use it. Component data comes from Make Me a Hanzi
 * (LGPL-3.0, derived from Unihan and CJKlib), imported locally by the owner;
 * it is not HSK content.
 */
import { z } from "zod";
import { HSK_BANDS } from "./curriculum";

export const COMPONENTS_SOURCE = "Make Me a Hanzi dictionary.txt (GNU LGPL v3 or later; derived from Unihan and CJKlib)";
export const COMPONENTS_URL = "https://github.com/skishore/makemeahanzi";
export const COMPONENTS_NOTE = "Components, sound and meaning parts, and character readings from Make Me a Hanzi (LGPL-3.0, from Unihan and CJKlib). Not HSK content.";

const HAN = /\p{Script=Han}/u;
/** Ideographic description characters (⿰ to ⿻) and the unknown-part mark. */
const IDS_OPERATOR = /[⿰-⿻？]/u;

export const ETYMOLOGY_TYPES = ["ideographic", "pictographic", "pictophonetic"] as const;

const lineSchema = z.object({
  character: z.string().min(1).max(2),
  pinyin: z.array(z.string()).default([]),
  decomposition: z.string().default("？"),
  radical: z.string().default(""),
  etymology: z
    .object({
      type: z.enum(ETYMOLOGY_TYPES),
      hint: z.string().nullable().optional(),
      phonetic: z.string().nullable().optional(),
      semantic: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export interface ComponentRecord {
  character: string;
  pinyin: string[];
  decomposition: string;
  /** The parts one level down, in order, without repeats; empty when unknown. */
  components: string[];
  radical: string;
  etymologyType: (typeof ETYMOLOGY_TYPES)[number] | null;
  hint: string | null;
  phonetic: string | null;
  semantic: string | null;
}

/** The parts named in an ideographic description sequence. */
export function componentsOf(decomposition: string): string[] {
  const out: string[] = [];
  for (const c of decomposition) {
    if (IDS_OPERATOR.test(c)) continue;
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

/** Reads dictionary.txt (one JSON object a line). Lines that don't fit are counted, not guessed at. */
export function parseComponents(text: string): { records: ComponentRecord[]; skipped: number } {
  const records: ComponentRecord[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let parsed: z.infer<typeof lineSchema>;
    try {
      const r = lineSchema.safeParse(JSON.parse(line));
      if (!r.success) {
        skipped += 1;
        continue;
      }
      parsed = r.data;
    } catch {
      skipped += 1;
      continue;
    }
    const valid = !parsed.decomposition.startsWith("？");
    const e = parsed.etymology ?? null;
    records.push({
      character: parsed.character,
      pinyin: parsed.pinyin.filter((p) => p.trim() !== ""),
      decomposition: parsed.decomposition,
      components: valid ? componentsOf(parsed.decomposition) : [],
      radical: parsed.radical,
      etymologyType: e?.type ?? null,
      hint: e?.hint ?? null,
      phonetic: e?.type === "pictophonetic" ? (e.phonetic ?? null) : null,
      semantic: e?.type === "pictophonetic" ? (e.semantic ?? null) : null,
    });
  }
  return { records, skipped };
}

// --- Pinyin ------------------------------------------------------------------------

const TONE_MARKS: Readonly<Record<string, number>> = { "̄": 1, "́": 2, "̌": 3, "̀": 4 };

/** A marked syllable split into its letters (ü kept) and tone (5 for neutral). */
export function syllableTone(syllable: string): { base: string; tone: number } {
  let tone = 5;
  let base = "";
  for (const c of syllable.toLowerCase().normalize("NFD")) {
    const t = TONE_MARKS[c];
    if (t) tone = t;
    else base += c;
  }
  return { base: base.normalize("NFC"), tone };
}

/** Every Chinese character of a set of words, with the number of words using it and the earliest band. */
export function characterUse(words: readonly { hanzi: string; band: string }[]): Map<string, { words: number; band: string }> {
  const order = (b: string) => (b === "7-9" ? 7 : Number(b));
  const out = new Map<string, { words: number; band: string }>();
  for (const w of words) {
    for (const c of new Set([...w.hanzi].filter((x) => HAN.test(x)))) {
      const cur = out.get(c);
      if (!cur) out.set(c, { words: 1, band: w.band });
      else out.set(c, { words: cur.words + 1, band: order(w.band) < order(cur.band) ? w.band : cur.band });
    }
  }
  return out;
}

export interface DrillQuestion {
  word: string;
  /** The word's pinyin, so the sound is given and only the form is asked. */
  pinyin: string | null;
  /** Which character of the word is blanked. */
  index: number;
  options: string[];
  answer: string;
}

/**
 * Homophone choice: a word you have met with one character blanked, and
 * characters that sound like it to choose from (same letters; same tone
 * first). Pure: the same inputs and random give the same questions.
 */
export function buildHomophoneDrill(
  words: readonly { hanzi: string; pinyin: string | null }[],
  readings: ReadonlyMap<string, readonly string[]>,
  pool: readonly string[],
  random: () => number,
  count = 10,
): DrillQuestion[] {
  const bySound = new Map<string, { char: string; tone: number }[]>();
  for (const c of pool) {
    for (const r of readings.get(c) ?? []) {
      const { base, tone } = syllableTone(r);
      const list = bySound.get(base) ?? [];
      if (!list.some((x) => x.char === c)) list.push({ char: c, tone });
      bySound.set(base, list);
    }
  }
  const shuffled = <T,>(xs: readonly T[]): T[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j] as T, a[i] as T];
    }
    return a;
  };
  const out: DrillQuestion[] = [];
  const asked = new Set<string>();
  for (const w of shuffled(words)) {
    if (out.length >= count) break;
    const chars = [...w.hanzi];
    for (const index of shuffled(chars.map((_, i) => i))) {
      const answer = chars[index] as string;
      if (!HAN.test(answer) || asked.has(answer)) continue;
      const reading = readings.get(answer)?.[0];
      if (!reading) continue;
      const { base, tone } = syllableTone(reading);
      const others = (bySound.get(base) ?? []).filter((x) => x.char !== answer && !chars.includes(x.char));
      if (others.length < 2) continue;
      const sameTone = shuffled(others.filter((x) => x.tone === tone));
      const otherTone = shuffled(others.filter((x) => x.tone !== tone));
      const distractors = [...sameTone, ...otherTone].slice(0, 3).map((x) => x.char);
      out.push({ word: w.hanzi, pinyin: w.pinyin, index, options: shuffled([answer, ...distractors]), answer });
      asked.add(answer);
      break;
    }
  }
  return out;
}

// --- API -----------------------------------------------------------------------------

export const characterListItemSchema = z.object({
  char: z.string(),
  /** Syllabus words that use it. */
  words: z.number().int().positive(),
  band: z.enum(HSK_BANDS),
  /** In a word you have met. */
  met: z.boolean(),
  pinyin: z.array(z.string()),
});
export type CharacterListItem = z.infer<typeof characterListItemSchema>;

export const characterListSchema = z.object({
  total: z.number().int(),
  met: z.number().int(),
  items: z.array(characterListItemSchema),
  componentsImported: z.boolean(),
  synthetic: z.boolean(),
});

const relatedSchema = z.object({ char: z.string(), pinyin: z.array(z.string()), band: z.enum(HSK_BANDS).nullable(), met: z.boolean() });

export const characterInfoSchema = z.object({
  char: z.string(),
  pinyin: z.array(z.string()),
  /** Null until component data is imported, or when the data doesn't cover the character. */
  components: z
    .object({
      decomposition: z.string(),
      parts: z.array(z.object({ char: z.string(), pinyin: z.array(z.string()) })),
      radical: z.string(),
      etymologyType: z.enum(ETYMOLOGY_TYPES).nullable(),
      hint: z.string().nullable(),
      phonetic: z.string().nullable(),
      semantic: z.string().nullable(),
    })
    .nullable(),
  componentsImported: z.boolean(),
  /** Syllabus words using it, and the first band one appears in; 0 and null when none does. */
  wordsUsing: z.number().int(),
  band: z.enum(HSK_BANDS).nullable(),
  /** Words you have met that use it, up to 8. */
  metWords: z.array(z.object({ hanzi: z.string(), pinyin: z.string().nullable() })),
  /** Syllabus characters sharing its sound part, or using it as theirs. */
  series: z.array(relatedSchema),
  /** Syllabus characters with the same sound, ignoring tone. */
  homophones: z.array(relatedSchema),
  /** The character's own syllabus entry, when the character list has it. */
  itemId: z.string().nullable(),
});
export type CharacterInfo = z.infer<typeof characterInfoSchema>;

export const drillSchema = z.object({
  questions: z.array(z.object({ word: z.string(), pinyin: z.string().nullable(), index: z.number().int(), options: z.array(z.string()), answer: z.string() })),
});

export const drillAnswersSchema = z
  .object({ answers: z.array(z.object({ word: z.string().max(20), answer: z.string().max(2), chosen: z.string().max(2) })).min(1).max(20) })
  .strict();
