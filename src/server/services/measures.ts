import type { D1Database } from "@cloudflare/workers-types";
import { TREND_SIZE, WRITING_RUBRIC_VERSION, writingRubric, writingTrend, type Measures } from "../../shared/measures";
import { localStudyDate, sessionPlanSchema } from "../../shared/session";
import { countHan } from "../../shared/tutor";
import { getSettings } from "./settings";

const WEEKS = 12;
const DAY_MS = 86_400_000;

/** Vocabulary size over time and the writing rubric trend (FR-043). */
export async function getMeasures(d1: D1Database, now: Date = new Date()): Promise<Measures> {
  const { timezone } = await getSettings(d1);

  // The first successful recall of each word, in reading.
  const firsts = (
    await d1
      .prepare(
        `SELECT MIN(pa.attempted_at) AS at FROM practice_attempts pa JOIN curriculum_items ci ON ci.id = pa.curriculum_item_id
WHERE ci.item_type = 'vocab' AND pa.skill = 'reading' AND pa.success = 1 AND pa.is_qualifying_recall = 1
GROUP BY pa.curriculum_item_id`,
      )
      .all<{ at: string }>()
  ).results.map((r) => localStudyDate(new Date(r.at), timezone));
  const weeks = Array.from({ length: WEEKS }, (_, i) => localStudyDate(new Date(now.getTime() - (WEEKS - 1 - i) * 7 * DAY_MS), timezone)).map((weekEnd) => ({
    weekEnd,
    recalled: firsts.filter((d) => d <= weekEnd).length,
  }));

  const placements = (
    await d1.prepare("SELECT finished_at, results_json FROM assessment_runs WHERE kind = 'placement' AND finished_at IS NOT NULL ORDER BY finished_at").all<{ finished_at: string; results_json: string }>()
  ).results.flatMap((r) => {
    try {
      const p = (JSON.parse(r.results_json) as { placement?: { estimatedWords?: number; sampleSize?: number } }).placement;
      return p && typeof p.estimatedWords === "number" ? [{ at: r.finished_at, estimatedWords: p.estimatedWords, sampleSize: p.sampleSize ?? 0 }] : [];
    } catch {
      return [];
    }
  });

  const written = (
    await d1
      .prepare("SELECT s.plan_json, sm.writing_json FROM session_materials sm JOIN sessions s ON s.id = sm.session_id WHERE sm.writing_json IS NOT NULL")
      .all<{ plan_json: string; writing_json: string }>()
  ).results
    .flatMap((r) => {
      try {
        const plan = sessionPlanSchema.parse(JSON.parse(r.plan_json));
        const w = JSON.parse(r.writing_json) as { answer?: string; at?: string };
        if (typeof w.answer !== "string" || typeof w.at !== "string") return [];
        return [{ at: w.at, rubric: writingRubric(plan, w.answer), chars: countHan(w.answer) }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.at.localeCompare(a.at));

  return {
    vocabulary: { weeks, placements },
    writing: {
      rubricVersion: WRITING_RUBRIC_VERSION,
      tasks: written.length,
      recent: writingTrend(written.slice(0, TREND_SIZE)),
      earlier: writingTrend(written.slice(TREND_SIZE, TREND_SIZE * 2)),
    },
  };
}
