/**
 * What the learner has met (SPEC §2.6 rule 4): every word a live session
 * targeted (stretch excepted) or that has any evidence, and the words of the
 * bands the latest placement test showed as known. Used to pitch the
 * tutor's replies and generated texts, and to measure their coverage.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { placementKnownBands } from "../../shared/assessment";
import type { HskBand } from "../../shared/curriculum";

const vocabularyCache = new Map<string, Set<string>>();

/** Every vocabulary written form of the active edition, for segmentation. Cached per edition. */
export async function vocabularySet(d1: D1Database): Promise<Set<string>> {
  const edition = await d1.prepare("SELECT id FROM curriculum_editions WHERE is_active = 1 LIMIT 1").first<{ id: string }>();
  if (!edition) return new Set();
  const cached = vocabularyCache.get(edition.id);
  if (cached) return cached;
  const rows = await d1.prepare("SELECT DISTINCT hanzi FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'vocab'").bind(edition.id).all<{ hanzi: string }>();
  const set = new Set(rows.results.map((r) => r.hanzi));
  if (set.size > 0) vocabularyCache.set(edition.id, set);
  return set;
}

export interface KnownWords {
  set: Set<string>;
  /** Most recently met first, for the tutor's instructions. */
  recent: string[];
}

/** Words met in live sessions or with evidence, plus the current session's own words. */
export async function knownWords(d1: D1Database, sessionId: string | null): Promise<KnownWords> {
  const rows = await d1
    .prepare(
      `SELECT ci.hanzi, MAX(at) AS at FROM (
  SELECT st.curriculum_item_id AS id, s.created_at AS at FROM session_targets st JOIN sessions s ON s.id = st.session_id
  WHERE st.role <> 'stretch' AND (s.status <> 'abandoned' OR s.id = ?1)
  UNION ALL
  SELECT curriculum_item_id AS id, updated_at AS at FROM mastery_states WHERE state <> 'unseen'
) m JOIN curriculum_items ci ON ci.id = m.id
WHERE ci.item_type = 'vocab'
GROUP BY ci.hanzi ORDER BY MAX(at) DESC`,
    )
    .bind(sessionId ?? "")
    .all<{ hanzi: string }>();
  const recent = rows.results.map((r) => r.hanzi);
  const set = new Set(recent);
  for (const w of await placementWords(d1)) set.add(w);
  return { set, recent };
}

/**
 * The words of the bands the latest placement test showed as known (play-test
 * fix C3): an HSK 2 learner's 你, 我 and 去 count as known for pitching texts
 * and measuring coverage. They are not mastery and get no review cards.
 */
export async function placementWords(d1: D1Database): Promise<string[]> {
  const run = await d1
    .prepare("SELECT edition_id, results_json FROM assessment_runs WHERE kind = 'placement' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1")
    .first<{ edition_id: string; results_json: string }>();
  if (!run) return [];
  let bands: HskBand[];
  try {
    const p = (JSON.parse(run.results_json) as { placement?: { bands?: { band: HskBand; known: number; total: number }[] } }).placement;
    bands = placementKnownBands(p?.bands ?? []);
  } catch {
    return [];
  }
  if (bands.length === 0) return [];
  const rows = await d1
    .prepare("SELECT DISTINCT hanzi FROM curriculum_items WHERE edition_id = ?1 AND item_type = 'vocab' AND hsk_band IN (SELECT value FROM json_each(?2))")
    .bind(run.edition_id, JSON.stringify(bands))
    .all<{ hanzi: string }>();
  return rows.results.map((r) => r.hanzi);
}

/** Mean length, in Chinese characters, of the learner's recent turns. */
export function meanLearnerChars(texts: readonly string[]): number {
  const recent = texts.slice(-10);
  if (recent.length === 0) return 0;
  const han = (t: string) => [...t].filter((c) => /\p{Script=Han}/u.test(c)).length;
  return recent.reduce((n, t) => n + han(t), 0) / recent.length;
}
