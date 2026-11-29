import type { D1Database } from "@cloudflare/workers-types";
import {
  COMPONENTS_SOURCE,
  COMPONENTS_URL,
  buildHomophoneDrill,
  characterUse,
  syllableTone,
  type CharacterInfo,
  type CharacterListItem,
  type ComponentRecord,
  type DrillQuestion,
} from "../../shared/characters";
import { getEdition, type HskBand } from "../../shared/curriculum";
import type { SqlStatement } from "./curriculum-import/types";
import { ApiError } from "../validation/errors";
import { knownWords } from "./known-words";

const CHUNK = 400;

/** Replaces the component table with the file's rows and records where they came from. */
export function componentStatements(editionId: string, records: readonly ComponentRecord[], file: { name: string; sha256: string }, importedAt: string): SqlStatement[] {
  const statements: SqlStatement[] = [{ sql: "DELETE FROM character_components", params: [] }];
  for (let i = 0; i < records.length; i += CHUNK) {
    statements.push({
      sql: `INSERT INTO character_components (character, pinyin_json, decomposition, components_json, radical, etymology_type, hint, phonetic, semantic, source_sha256)
SELECT json_extract(value, '$.c'), json_extract(value, '$.p'), json_extract(value, '$.d'), json_extract(value, '$.k'), json_extract(value, '$.r'),
  json_extract(value, '$.t'), json_extract(value, '$.h'), json_extract(value, '$.ph'), json_extract(value, '$.s'), ?2
FROM json_each(?1)`,
      params: [
        JSON.stringify(
          records.slice(i, i + CHUNK).map((r) => ({
            c: r.character,
            p: JSON.stringify(r.pinyin),
            d: r.decomposition,
            k: JSON.stringify(r.components),
            r: r.radical,
            t: r.etymologyType,
            h: r.hint,
            ph: r.phonetic,
            s: r.semantic,
          })),
        ),
        file.sha256,
      ],
    });
  }
  statements.push({
    sql: `INSERT INTO source_manifests (id, edition_id, dataset_kind, source_url, commit_sha, sha256, rights_note, field_mapping_version, verification_status, record_count, imported_at)
VALUES (?1, ?2, 'components', ?3, NULL, ?4, ?5, 'makemeahanzi-v1', 'unverified', ?6, ?7)
ON CONFLICT(id) DO UPDATE SET record_count = excluded.record_count, imported_at = excluded.imported_at`,
    params: [
      `${editionId}:components:${file.sha256}`,
      editionId,
      `${COMPONENTS_URL}#${file.name}`,
      file.sha256,
      `${COMPONENTS_SOURCE}. Character components, sound and meaning parts and readings, shown beside HSK entries; not part of the HSK syllabus. Imported locally by the owner.`,
      records.length,
      importedAt,
    ],
  });
  return statements;
}

interface Pools {
  editionId: string;
  use: Map<string, { words: number; band: string }>;
  /** Readings of every syllabus character, from the component data. */
  readings: Map<string, string[]>;
}

const poolCache = new Map<string, Pools>();

async function pools(d1: D1Database): Promise<Pools> {
  const edition = await d1.prepare("SELECT id FROM curriculum_editions WHERE is_active = 1 LIMIT 1").first<{ id: string }>();
  if (!edition) throw new ApiError("CURRICULUM_MISSING", "Import the HSK vocabulary first: characters are taken from its words.");
  const imported = (await d1.prepare("SELECT COUNT(*) AS n FROM character_components").first<{ n: number }>())?.n ?? 0;
  const key = `${edition.id}:${imported}`;
  const cached = poolCache.get(key);
  if (cached) return cached;
  const words = (await d1.prepare("SELECT hanzi, hsk_band AS band FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'vocab'").bind(edition.id).all<{ hanzi: string; band: string }>()).results;
  const use = characterUse(words);
  const rows = (
    await d1
      .prepare("SELECT character, pinyin_json FROM character_components WHERE character IN (SELECT value FROM json_each(?1))")
      .bind(JSON.stringify([...use.keys()]))
      .all<{ character: string; pinyin_json: string }>()
  ).results;
  const readings = new Map(rows.map((r) => [r.character, JSON.parse(r.pinyin_json) as string[]]));
  const p = { editionId: edition.id, use, readings };
  if (words.length > 0) poolCache.set(key, p);
  return p;
}

/** Characters in words the learner has met. */
async function metCharacters(d1: D1Database): Promise<{ chars: Set<string>; words: string[] }> {
  const known = await knownWords(d1, null);
  return { chars: new Set(known.recent.flatMap((w) => [...w])), words: known.recent };
}

const bandOrder = (b: string) => (b === "7-9" ? 7 : Number(b));

/** Syllabus characters, most used first (FR-041: frequency order within the syllabus). */
export async function listCharacters(d1: D1Database, offset: number, limit: number): Promise<{ total: number; met: number; items: CharacterListItem[]; componentsImported: boolean; synthetic: boolean }> {
  const p = await pools(d1);
  const { chars } = await metCharacters(d1);
  const all = [...p.use].sort((a, b) => b[1].words - a[1].words || bandOrder(a[1].band) - bandOrder(b[1].band) || a[0].localeCompare(b[0]));
  return {
    total: all.length,
    met: all.filter(([c]) => chars.has(c)).length,
    items: all.slice(offset, offset + limit).map(([char, u]) => ({ char, words: u.words, band: u.band as HskBand, met: chars.has(char), pinyin: p.readings.get(char) ?? [] })),
    componentsImported: p.readings.size > 0,
    synthetic: getEdition(p.editionId)?.synthetic ?? false,
  };
}

interface ComponentRow {
  character: string;
  pinyin_json: string;
  decomposition: string;
  components_json: string;
  radical: string;
  etymology_type: "ideographic" | "pictographic" | "pictophonetic" | null;
  hint: string | null;
  phonetic: string | null;
  semantic: string | null;
}

export async function characterInfo(d1: D1Database, char: string): Promise<CharacterInfo> {
  const p = await pools(d1);
  const row = await d1.prepare("SELECT * FROM character_components WHERE character = ?1").bind(char).first<ComponentRow>();
  const use = p.use.get(char);
  if (!row && !use) throw new ApiError("NOT_FOUND", "That character is in no syllabus word and has no component data.");
  const met = await metCharacters(d1);
  const related = (c: string) => ({ char: c, pinyin: p.readings.get(c) ?? [], band: (p.use.get(c)?.band ?? null) as HskBand | null, met: met.chars.has(c) });

  const parts = row ? (JSON.parse(row.components_json) as string[]) : [];
  const partRows = parts.length
    ? (await d1.prepare("SELECT character, pinyin_json FROM character_components WHERE character IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(parts)).all<{ character: string; pinyin_json: string }>()).results
    : [];
  const partReadings = new Map(partRows.map((r) => [r.character, JSON.parse(r.pinyin_json) as string[]]));

  // The sound series: characters sharing its sound part, and characters using it as their sound part.
  const seriesRows = (
    await d1
      .prepare("SELECT character FROM character_components WHERE character <> ?1 AND (phonetic = ?1 OR (?2 IS NOT NULL AND (phonetic = ?2 OR character = ?2)))")
      .bind(char, row?.phonetic ?? null)
      .all<{ character: string }>()
  ).results;
  const series = seriesRows
    .map((r) => r.character)
    .filter((c) => p.use.has(c))
    .sort((a, b) => bandOrder(p.use.get(a)?.band ?? "7-9") - bandOrder(p.use.get(b)?.band ?? "7-9"))
    .slice(0, 16)
    .map(related);

  const reading = (row ? (JSON.parse(row.pinyin_json) as string[]) : (p.readings.get(char) ?? []))[0];
  const sound = reading ? syllableTone(reading).base : null;
  const homophones = sound
    ? [...p.readings]
        .filter(([c, rs]) => c !== char && rs.some((r) => syllableTone(r).base === sound))
        .sort((a, b) => (p.use.get(b[0])?.words ?? 0) - (p.use.get(a[0])?.words ?? 0))
        .slice(0, 16)
        .map(([c]) => related(c))
    : [];

  const metForms = met.words.filter((w) => w.includes(char)).slice(0, 8);
  const metWords = metForms.length
    ? (
        await d1
          .prepare("SELECT hanzi, MIN(pinyin) AS pinyin FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'vocab' AND hanzi IN (SELECT value FROM json_each(?2)) GROUP BY hanzi")
          .bind(p.editionId, JSON.stringify(metForms))
          .all<{ hanzi: string; pinyin: string | null }>()
      ).results
    : [];
  const item = await d1.prepare("SELECT id FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'character' AND hanzi = ?2 ORDER BY source_id LIMIT 1").bind(p.editionId, char).first<{ id: string }>();

  return {
    char,
    pinyin: row ? (JSON.parse(row.pinyin_json) as string[]) : [],
    components: row
      ? {
          decomposition: row.decomposition,
          parts: parts.map((c) => ({ char: c, pinyin: partReadings.get(c) ?? [] })),
          radical: row.radical,
          etymologyType: row.etymology_type,
          hint: row.hint,
          phonetic: row.phonetic,
          semantic: row.semantic,
        }
      : null,
    componentsImported: p.readings.size > 0,
    wordsUsing: use?.words ?? 0,
    band: (use?.band ?? null) as HskBand | null,
    metWords: metForms.map((h) => ({ hanzi: h, pinyin: metWords.find((m) => m.hanzi === h)?.pinyin ?? null })),
    series,
    homophones,
    itemId: item?.id ?? null,
  };
}

/** Ten homophone questions on words the learner has met. */
export async function homophoneDrill(d1: D1Database, random: () => number = Math.random): Promise<DrillQuestion[]> {
  const p = await pools(d1);
  const { words } = await metCharacters(d1);
  if (words.length === 0) return [];
  const rows = (
    await d1
      .prepare("SELECT hanzi, MIN(pinyin) AS pinyin FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'vocab' AND hanzi IN (SELECT value FROM json_each(?2)) GROUP BY hanzi")
      .bind(p.editionId, JSON.stringify(words.slice(0, 300)))
      .all<{ hanzi: string; pinyin: string | null }>()
  ).results;
  return buildHomophoneDrill(rows, p.readings, [...p.readings.keys()], random);
}

/**
 * Records drill answers against the character's own syllabus entry, where
 * there is one. A choice among four is not recall, so it never counts toward
 * mastery; it shows in the skill balance as reading practice.
 */
export async function recordDrill(d1: D1Database, answers: readonly { word: string; answer: string; chosen: string }[], now: Date = new Date()): Promise<{ recorded: number; correct: number }> {
  const p = await pools(d1);
  const at = now.toISOString();
  let recorded = 0;
  for (const a of answers) {
    if (!a.word.includes(a.answer)) throw new ApiError("BAD_REQUEST", "Each answer must be a character of its word.");
  }
  const items = (
    await d1
      .prepare("SELECT hanzi, MIN(id) AS id FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'character' AND hanzi IN (SELECT value FROM json_each(?2)) GROUP BY hanzi")
      .bind(p.editionId, JSON.stringify(answers.map((a) => a.answer)))
      .all<{ hanzi: string; id: string }>()
  ).results;
  const idOf = new Map(items.map((r) => [r.hanzi, r.id]));
  const statements = answers.flatMap((a) => {
    const id = idOf.get(a.answer);
    if (!id) return [];
    recorded += 1;
    const ok = a.chosen === a.answer;
    return [
      d1
        .prepare(
          `INSERT INTO practice_attempts (id, session_id, curriculum_item_id, skill, assessment_type, prompt_id, user_response, score, score_source, is_qualifying_recall, success, attempted_at)
VALUES (?1, NULL, ?2, 'reading', 'homophone_choice', ?3, ?4, ?5, 'rubric', 0, ?6, ?7)`,
        )
        .bind(crypto.randomUUID(), id, a.word, a.chosen, ok ? 1 : 0, ok ? 1 : 0, at),
    ];
  });
  if (statements.length) await d1.batch(statements);
  return { recorded, correct: answers.filter((a) => a.chosen === a.answer).length };
}
