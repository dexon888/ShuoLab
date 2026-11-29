import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/server";
import { FakeTutorProvider } from "../../src/server/providers/fake";
import { applyStatements } from "../../src/server/services/curriculum-import";
import { SYNTHETIC_EDITION_ID } from "../../src/shared/curriculum";
import { materialsResponseSchema } from "../../src/shared/lesson";
import { measuresSchema, writingRubric } from "../../src/shared/measures";
import { planResponseSchema } from "../../src/shared/session";
import { syntheticSections } from "../fixtures/synthetic-sections";
import { makeSyntheticRecords, toCsv } from "../fixtures/synthetic-vocab";
import { createTestDatabase, type TestDatabase } from "../helpers/d1";
import { prepare, sourceFile } from "../helpers/import";

// SYNTHETIC placeholder vocabulary and sections, and the local stand-in tutor: no model is called.
let database: TestDatabase;
const tutor = new FakeTutorProvider();
const app = createApp({ tutor: () => tutor });
const send = (method: string, path: string, body?: unknown) =>
  app.request(`http://localhost/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }, { DB: database.db, APP_ENV: "development", DEV_AUTH_BYPASS: "true" });
const measures = async () => measuresSchema.parse(await (await send("GET", "/progress/measures")).json());
const records = makeSyntheticRecords();

beforeAll(async () => {
  database = await createTestDatabase();
  const vocab = prepare([sourceFile("all.csv", toCsv(records))]);
  if (!vocab.ok) throw new Error("vocab fixture rejected");
  await applyStatements(database.db, vocab.statements);
  await applyStatements(database.db, syntheticSections(records));
}, 60_000);

afterAll(async () => {
  await database.dispose();
});

describe("measurement (FR-043)", () => {
  it("starts empty, with twelve weeks", async () => {
    const m = await measures();
    expect(m.vocabulary.weeks).toHaveLength(12);
    expect(m.vocabulary.weeks.every((w) => w.recalled === 0)).toBe(true);
    expect(m.vocabulary.placements).toEqual([]);
    expect(m.writing).toMatchObject({ tasks: 0, recent: null, earlier: null });
  });

  it("counts each word once, from its first successful recall, by week", async () => {
    const now = Date.now();
    const at = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
    const rows: [number, number, number, number][] = [
      // item, days ago, success, qualifying
      [1, 30, 1, 1],
      [1, 2, 1, 1],
      [2, 9, 1, 1],
      [3, 1, 0, 1],
      [4, 1, 1, 0],
    ];
    for (const [n, days, ok, q] of rows) {
      await database.db
        .prepare(
          "INSERT INTO practice_attempts (id, session_id, curriculum_item_id, skill, assessment_type, prompt_id, score_source, is_qualifying_recall, success, attempted_at) VALUES (?1, NULL, ?2, 'reading', 'review_self_rating', 'x', 'self', ?3, ?4, ?5)",
        )
        .bind(crypto.randomUUID(), `${SYNTHETIC_EDITION_ID}:vocab:${n}`, q, ok, at(days))
        .run();
    }
    await database.db
      .prepare("INSERT INTO assessment_runs (id, owner_id, edition_id, kind, hsk_band, rubric_version, started_at, finished_at, results_json, metadata_json) VALUES (?1, 'owner', ?2, 'placement', '1', 'v', ?3, ?3, ?4, '{}')")
      .bind(crypto.randomUUID(), SYNTHETIC_EDITION_ID, at(3), JSON.stringify({ placement: { estimatedWords: 640, sampleSize: 42 } }))
      .run();

    const m = await measures();
    const weeks = m.vocabulary.weeks.map((w) => w.recalled);
    // Word 1 from 30 days ago, word 2 from 9 days ago; 3 failed, 4 wasn't recall.
    expect(weeks.at(-1)).toBe(2);
    expect(weeks.at(-2)).toBe(2);
    expect(weeks.at(-3)).toBe(1);
    expect(weeks[0]).toBe(0);
    expect(m.vocabulary.placements).toEqual([{ at: at(3), estimatedWords: 640, sampleSize: 42 }]);
  });

  it("scores written tasks with the rubric, recent against earlier", async () => {
    const plan = await send("POST", "/sessions/plan", { durationMinutes: 20, studyBand: "1" });
    const session = planResponseSchema.parse(await plan.json()).session;
    expect((await send("POST", `/sessions/${session.id}/materials`, {})).status).toBe(201);
    const words = session.plan.targets.filter((t) => t.role !== "stretch").map((t) => t.hanzi);
    const answer = `我今天学了${words.slice(0, 2).join("和")}。我很喜欢学习。明天我还要学习更多。`;
    const written = materialsResponseSchema.parse(await (await send("POST", `/sessions/${session.id}/materials/writing`, { answer })).json());
    expect(written.materials.writing.result?.answer).toBe(answer);

    let m = await measures();
    expect(m.writing.tasks).toBe(1);
    expect(m.writing.recent).toBeNull();

    // Copies of that session with older and weaker answers, to fill both halves of the trend.
    const answers = ["我好。", "我今天很好。我很忙。", "我们学习。", "好。", "我很好。今天很好。我们学习了。"];
    for (const [i, text] of answers.entries()) {
      const id = crypto.randomUUID();
      await database.db
        .prepare(`INSERT INTO sessions (id, owner_id, kind, edition_id, local_study_date, duration_target_min, status, plan_json, created_at) SELECT ?1, owner_id, kind, edition_id, '2026-01-0${i + 1}', duration_target_min, 'complete', plan_json, created_at FROM sessions WHERE id = ?2`)
        .bind(id, session.id)
        .run();
      await database.db
        .prepare("INSERT INTO session_materials (session_id, status, source, stand_in, covers_targets, content_json, writing_json, created_at) SELECT ?1, status, source, stand_in, covers_targets, content_json, ?3, created_at FROM session_materials WHERE session_id = ?2")
        .bind(id, session.id, JSON.stringify({ answer: text, mode: "typed", checks: [], passed: false, at: `2026-01-0${i + 1}T00:00:00.000Z` }))
        .run();
    }
    m = await measures();
    expect(m.writing.tasks).toBe(6);
    expect(m.writing.recent?.sample).toBe(5);
    expect(m.writing.earlier).toBeNull();
    const best = writingRubric(session.plan, answer);
    expect(best.scores.words).toBe(2);
    expect(best.scores.sentences).toBe(2);
    expect(m.writing.recent?.share).toBeGreaterThan(0);
  });
});
