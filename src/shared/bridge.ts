/**
 * The bridge to real Mandarin (SPEC §17 Phase 7, FR-042): paste any text to
 * see how much of it you know, add its new syllabus words to review with the
 * sentence you met them in, and log listening and reading done outside the
 * app. The pasted text is analysed and not kept.
 */
import { z } from "zod";
import { HSK_BANDS } from "./curriculum";

export const MAX_PASTE_CHARS = 5000;
export const MAX_SENTENCE_CHARS = 200;

const HAN = /\p{Script=Han}/u;
const MAX_WORD = 6;
const SENTENCE_END = /[。！？!?；;\n]/u;

export type TokenKind = "known" | "syllabus" | "outside" | "other";

export interface Token {
  t: string;
  kind: TokenKind;
}

/**
 * Splits text into tokens: syllabus words by longest match, other Chinese
 * characters one by one, and runs of anything else kept as they are, so the
 * text can be shown again exactly. Pure.
 */
export function tokenize(text: string, vocabulary: ReadonlySet<string>, known: ReadonlySet<string>): Token[] {
  const out: Token[] = [];
  const chars = [...text];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i] as string;
    if (!HAN.test(ch)) {
      let j = i + 1;
      while (j < chars.length && !HAN.test(chars[j] as string)) j += 1;
      out.push({ t: chars.slice(i, j).join(""), kind: "other" });
      i = j;
      continue;
    }
    let taken = 1;
    for (let len = Math.min(MAX_WORD, chars.length - i); len > 1; len--) {
      if (vocabulary.has(chars.slice(i, i + len).join(""))) {
        taken = len;
        break;
      }
    }
    const t = chars.slice(i, i + taken).join("");
    out.push({ t, kind: known.has(t) ? "known" : vocabulary.has(t) ? "syllabus" : "outside" });
    i += taken;
  }
  return out;
}

/** Groups tokens into sentences, each ending at its punctuation or a line break. */
export function sentences(tokens: readonly Token[]): Token[][] {
  const out: Token[][] = [];
  let current: Token[] = [];
  for (const tok of tokens) {
    if (tok.kind !== "other" || !SENTENCE_END.test(tok.t)) {
      current.push(tok);
      continue;
    }
    // Split an "other" run at its sentence ends.
    let rest = tok.t;
    let at = rest.search(SENTENCE_END);
    while (at >= 0) {
      current.push({ t: rest.slice(0, at + 1), kind: "other" });
      if (current.some((x) => x.kind !== "other")) out.push(current);
      current = [];
      rest = rest.slice(at + 1);
      at = rest.search(SENTENCE_END);
    }
    if (rest) current.push({ t: rest, kind: "other" });
  }
  if (current.some((x) => x.kind !== "other")) out.push(current);
  return out;
}

export const tokenSchema = z.object({ t: z.string(), kind: z.enum(["known", "syllabus", "outside", "other"]) });

export const analyseRequestSchema = z.object({ text: z.string().trim().min(1).max(MAX_PASTE_CHARS) }).strict();

export const newWordSchema = z.object({
  itemId: z.string(),
  hanzi: z.string(),
  pinyin: z.string().nullable(),
  band: z.enum(HSK_BANDS),
  /** First sense of a sourced meaning, when one is imported. */
  meaning: z.string().nullable(),
  /** How often it appears in the text. */
  count: z.number().int().positive(),
  /** The first sentence it appears in, trimmed, for adding with it. */
  sentence: z.string(),
});
export type NewWord = z.infer<typeof newWordSchema>;

export const analysisSchema = z.object({
  synthetic: z.boolean(),
  /** Chinese tokens: known, new syllabus words, and outside the syllabus. */
  counts: z.object({ known: z.number().int(), syllabus: z.number().int(), outside: z.number().int() }),
  /** Known Chinese tokens over all Chinese tokens, or null without any. */
  coverage: z.number().min(0).max(1).nullable(),
  sentences: z.array(z.array(tokenSchema)),
  /** New syllabus words, most frequent first. */
  newWords: z.array(newWordSchema),
  /** Sentences with exactly one new syllabus word and nothing outside the syllabus: the easiest to learn from. */
  oneAway: z.array(z.object({ sentence: z.string(), itemId: z.string() })),
  /** Characters outside the syllabus, most frequent first. */
  outside: z.array(z.object({ t: z.string(), count: z.number().int() })),
});
export type Analysis = z.infer<typeof analysisSchema>;

/** The plain text of a sentence's tokens, trimmed and cut to a storable length. */
export function sentenceText(tokens: readonly Token[]): string {
  return tokens
    .map((x) => x.t)
    .join("")
    .trim()
    .slice(0, MAX_SENTENCE_CHARS);
}

export const mineRequestSchema = z
  .object({
    itemId: z.string().min(1).max(200),
    sentence: z.string().trim().min(1).max(MAX_SENTENCE_CHARS),
    source: z.string().trim().max(80).default(""),
  })
  .strict();

export const minedSentenceSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  hanzi: z.string(),
  sentence: z.string(),
  source: z.string(),
  createdAt: z.string(),
});
export type MinedSentence = z.infer<typeof minedSentenceSchema>;

export const mineResponseSchema = z.object({
  mined: minedSentenceSchema,
  /** Review cards made now; 0 when the word already had them. */
  cardsCreated: z.number().int().nonnegative(),
});

export const INPUT_KINDS = ["listening", "reading"] as const;
export type InputKind = (typeof INPUT_KINDS)[number];

export const inputLogRequestSchema = z
  .object({
    kind: z.enum(INPUT_KINDS),
    minutes: z.number().int().min(1).max(600),
    source: z.string().trim().min(1).max(80),
    /** The local day it happened; today when left out. */
    day: z.iso.date().optional(),
  })
  .strict();
export type InputLogRequest = z.infer<typeof inputLogRequestSchema>;

export const inputEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(INPUT_KINDS),
  minutes: z.number().int(),
  source: z.string(),
  day: z.string(),
  createdAt: z.string(),
});
export type InputEntry = z.infer<typeof inputEntrySchema>;

export const inputLogResponseSchema = z.object({
  entries: z.array(inputEntrySchema),
  minutesThisWeek: z.number().int().nonnegative(),
  minutesTotal: z.number().int().nonnegative(),
});
export type InputLogResponse = z.infer<typeof inputLogResponseSchema>;

export const minedListSchema = z.object({ mined: z.array(minedSentenceSchema) });
