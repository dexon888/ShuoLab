import type { D1Database } from "@cloudflare/workers-types";
import {
  sentenceText,
  sentences,
  tokenize,
  type Analysis,
  type InputEntry,
  type InputLogRequest,
  type InputLogResponse,
  type MinedSentence,
  type NewWord,
} from "../../shared/bridge";
import { getEdition, type HskBand } from "../../shared/curriculum";
import { localStudyDate } from "../../shared/session";
import { ApiError } from "../validation/errors";
import { MEANING_SQL, withGlosses } from "./assessment";
import { knownWords, vocabularySet } from "./known-words";
import { introduceWords } from "./review";
import { getSettings } from "./settings";

/** How many new words and outside characters an analysis lists. */
const LIST_LIMIT = 40;

/** Analyses pasted text against the syllabus and what the learner has met. Nothing is stored. */
export async function analyseText(d1: D1Database, text: string): Promise<Analysis> {
  const edition = await d1.prepare("SELECT id FROM curriculum_editions WHERE is_active = 1 LIMIT 1").first<{ id: string }>();
  if (!edition) throw new ApiError("CURRICULUM_MISSING", "Import the HSK vocabulary first: the analysis compares the text with it.");
  const [vocabulary, known] = await Promise.all([vocabularySet(d1), knownWords(d1, null)]);
  const tokens = tokenize(text, vocabulary, known.set);
  const grouped = sentences(tokens);

  const counts = { known: 0, syllabus: 0, outside: 0 };
  const newCount = new Map<string, number>();
  const firstSentence = new Map<string, string>();
  const outside = new Map<string, number>();
  for (const s of grouped) {
    const plain = sentenceText(s);
    for (const tok of s) {
      if (tok.kind === "other") continue;
      counts[tok.kind] += 1;
      if (tok.kind === "syllabus") {
        newCount.set(tok.t, (newCount.get(tok.t) ?? 0) + 1);
        if (!firstSentence.has(tok.t)) firstSentence.set(tok.t, plain);
      } else if (tok.kind === "outside") {
        outside.set(tok.t, (outside.get(tok.t) ?? 0) + 1);
      }
    }
  }

  // One entry per written form: the lowest band, then the first in syllabus order.
  const forms = [...newCount.keys()];
  const rows =
    forms.length === 0
      ? []
      : (
          await d1
            .prepare(
              `SELECT ci.id, ci.hanzi, ci.pinyin, ci.hsk_band, ${MEANING_SQL} FROM curriculum_items ci
WHERE ci.edition_id = ?1 AND ci.item_type = 'vocab' AND ci.hanzi IN (SELECT value FROM json_each(?2))
ORDER BY CASE ci.hsk_band WHEN '7-9' THEN 7 ELSE CAST(ci.hsk_band AS INTEGER) END, ci.source_id`,
            )
            .bind(edition.id, JSON.stringify(forms))
            .all<{ id: string; hanzi: string; pinyin: string | null; hsk_band: string; meaning: string | null }>()
        ).results;
  const byForm = new Map<string, (typeof rows)[number]>();
  for (const r of withGlosses(rows)) if (!byForm.has(r.hanzi)) byForm.set(r.hanzi, r);

  const newWords: NewWord[] = forms
    .flatMap((f) => {
      const r = byForm.get(f);
      return r
        ? [{ itemId: r.id, hanzi: r.hanzi, pinyin: r.pinyin, band: r.hsk_band as HskBand, meaning: r.meaning, count: newCount.get(f) ?? 1, sentence: firstSentence.get(f) ?? "" }]
        : [];
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, LIST_LIMIT);

  const oneAway = grouped.flatMap((s) => {
    const fresh = s.filter((x) => x.kind === "syllabus");
    if (fresh.length !== 1 || s.some((x) => x.kind === "outside")) return [];
    const r = byForm.get((fresh[0] as { t: string }).t);
    return r ? [{ sentence: sentenceText(s), itemId: r.id }] : [];
  });

  const chinese = counts.known + counts.syllabus + counts.outside;
  return {
    synthetic: getEdition(edition.id)?.synthetic ?? false,
    counts,
    coverage: chinese > 0 ? Math.round((counts.known / chinese) * 1000) / 1000 : null,
    sentences: grouped,
    newWords,
    oneAway: oneAway.slice(0, LIST_LIMIT),
    outside: [...outside].map(([t, count]) => ({ t, count })).sort((a, b) => b.count - a.count).slice(0, LIST_LIMIT),
  };
}

interface MinedRow {
  id: string;
  curriculum_item_id: string;
  hanzi: string;
  sentence: string;
  source: string;
  created_at: string;
}

const toMined = (r: MinedRow): MinedSentence => ({ id: r.id, itemId: r.curriculum_item_id, hanzi: r.hanzi, sentence: r.sentence, source: r.source, createdAt: r.created_at });

/** Adds a syllabus word to review with the sentence it was met in. The word must be in the sentence. */
export async function mineSentence(d1: D1Database, body: { itemId: string; sentence: string; source: string }, now: Date = new Date()): Promise<{ mined: MinedSentence; cardsCreated: number }> {
  const item = await d1.prepare("SELECT id, hanzi, item_type FROM curriculum_items WHERE id = ?1").bind(body.itemId).first<{ id: string; hanzi: string; item_type: string }>();
  if (!item || item.item_type !== "vocab") throw new ApiError("NOT_FOUND", "No such syllabus word.");
  if (!body.sentence.includes(item.hanzi)) throw new ApiError("BAD_REQUEST", "The sentence doesn't contain the word.");
  const id = crypto.randomUUID();
  const at = now.toISOString();
  await d1.prepare("INSERT INTO mined_sentences (id, curriculum_item_id, sentence, source, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, item.id, body.sentence, body.source, at).run();
  const cardsCreated = await introduceWords(d1, [item.id], now);
  return { mined: { id, itemId: item.id, hanzi: item.hanzi, sentence: body.sentence, source: body.source, createdAt: at }, cardsCreated };
}

export async function listMined(d1: D1Database): Promise<MinedSentence[]> {
  return (
    await d1
      .prepare("SELECT m.id, m.curriculum_item_id, ci.hanzi, m.sentence, m.source, m.created_at FROM mined_sentences m JOIN curriculum_items ci ON ci.id = m.curriculum_item_id ORDER BY m.created_at DESC, m.id DESC LIMIT 30")
      .all<MinedRow>()
  ).results.map(toMined);
}

interface InputRow {
  id: string;
  kind: "listening" | "reading";
  minutes: number;
  source: string;
  day: string;
  created_at: string;
}

const toEntry = (r: InputRow): InputEntry => ({ id: r.id, kind: r.kind, minutes: r.minutes, source: r.source, day: r.day, createdAt: r.created_at });

export async function logInput(d1: D1Database, body: InputLogRequest, now: Date = new Date()): Promise<InputEntry> {
  const { timezone } = await getSettings(d1);
  const today = localStudyDate(now, timezone);
  const day = body.day ?? today;
  if (day > today) throw new ApiError("BAD_REQUEST", "That day hasn't happened yet.");
  const id = crypto.randomUUID();
  const at = now.toISOString();
  await d1.prepare("INSERT INTO input_log (id, kind, minutes, source, day, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(id, body.kind, body.minutes, body.source, day, at).run();
  return { id, kind: body.kind, minutes: body.minutes, source: body.source, day, createdAt: at };
}

export async function inputLog(d1: D1Database, now: Date = new Date()): Promise<InputLogResponse> {
  const { timezone } = await getSettings(d1);
  const weekAgo = localStudyDate(new Date(now.getTime() - 6 * 86_400_000), timezone);
  const entries = (await d1.prepare("SELECT * FROM input_log ORDER BY day DESC, created_at DESC LIMIT 20").all<InputRow>()).results.map(toEntry);
  const totals = await d1
    .prepare("SELECT COALESCE(SUM(CASE WHEN day >= ?1 THEN minutes ELSE 0 END), 0) AS week, COALESCE(SUM(minutes), 0) AS total FROM input_log")
    .bind(weekAgo)
    .first<{ week: number; total: number }>();
  return { entries, minutesThisWeek: totals?.week ?? 0, minutesTotal: totals?.total ?? 0 };
}

export async function deleteInput(d1: D1Database, id: string): Promise<void> {
  const res = await d1.prepare("DELETE FROM input_log WHERE id = ?1").bind(id).run();
  if ((res.meta.changes ?? 0) === 0) throw new ApiError("NOT_FOUND", "No such entry.");
}
