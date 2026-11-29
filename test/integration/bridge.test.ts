import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server";
import { applyStatements } from "../../src/server/services/curriculum-import";
import { analysisSchema, inputLogResponseSchema, minedListSchema, mineResponseSchema } from "../../src/shared/bridge";
import { SYNTHETIC_EDITION_ID } from "../../src/shared/curriculum";
import { dueResponseSchema } from "../../src/shared/review";
import { progressSummarySchema } from "../../src/shared/progress";
import { makeSyntheticRecords, toCsv } from "../fixtures/synthetic-vocab";
import { createTestDatabase, type TestDatabase } from "../helpers/d1";
import { prepare, sourceFile } from "../helpers/import";

// SYNTHETIC placeholder vocabulary ("样例词" + number): not HSK content.
let database: TestDatabase;
const app = createApp();
const send = (method: string, path: string, body?: unknown) =>
  app.request(`http://localhost/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }, { DB: database.db, APP_ENV: "development", DEV_AUTH_BYPASS: "true" });
const item = (n: number) => `${SYNTHETIC_EDITION_ID}:vocab:${n}`;

const TEXT = "样例词1样例词2样例词6。样例词1龘。\n样例词7样例词8样例词7！";
const records = makeSyntheticRecords();

beforeAll(async () => {
  database = await createTestDatabase();
  const vocab = prepare([sourceFile("all.csv", toCsv(makeSyntheticRecords()))]);
  if (!vocab.ok) throw new Error("vocab fixture rejected");
  await applyStatements(database.db, vocab.statements);
  await database.db
    .prepare("INSERT INTO mastery_states (owner_id, curriculum_item_id, skill, state, first_seen_at, updated_at) SELECT 'owner', id, 'reading', 'introduced', '2026-11-01', '2026-11-01' FROM curriculum_items WHERE item_type = 'vocab' AND source_id IN ('1','2','3','4','5')")
    .run();
}, 60_000);

afterAll(async () => {
  await database.dispose();
});

beforeEach(async () => {
  await database.db.prepare("DELETE FROM mined_sentences").run();
  await database.db.prepare("DELETE FROM input_log").run();
  await database.db.prepare("DELETE FROM review_cards").run();
});

describe("the bridge to real Mandarin (FR-042)", () => {
  it("measures a pasted text against what has been met, and keeps nothing", async () => {
    const res = await send("POST", "/bridge/analyse", { text: TEXT });
    expect(res.status, await res.clone().text()).toBe(200);
    const a = analysisSchema.parse(await res.json());
    expect(a.synthetic).toBe(true);
    expect(a.counts).toEqual({ known: 3, syllabus: 4, outside: 1 });
    expect(a.coverage).toBe(0.375);
    expect(a.sentences).toHaveLength(3);
    expect(a.newWords.map((w) => [w.hanzi, w.count])).toEqual([
      ["样例词7", 2],
      ["样例词6", 1],
      ["样例词8", 1],
    ]);
    expect(a.newWords[1]?.sentence).toBe("样例词1样例词2样例词6。");
    expect(a.oneAway).toEqual([{ sentence: "样例词1样例词2样例词6。", itemId: item(6) }]);
    expect(a.outside).toEqual([{ t: "龘", count: 1 }]);
    // Nothing about the text is stored.
    const rows = await database.db.prepare("SELECT (SELECT COUNT(*) FROM mined_sentences) + (SELECT COUNT(*) FROM input_log) AS n").first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });

  it("adds a word to review with its sentence, once, and shows the sentence on its cards", async () => {
    const body = { itemId: item(6), sentence: "样例词1样例词2样例词6。", source: "A blog" };
    const first = mineResponseSchema.parse(await (await send("POST", "/bridge/mined", body)).json());
    expect(first.cardsCreated).toBe(2);
    expect(first.mined).toMatchObject({ hanzi: "样例词6", source: "A blog" });
    const again = await send("POST", "/bridge/mined", body);
    expect(again.status).toBe(201);
    expect(mineResponseSchema.parse(await again.json()).cardsCreated).toBe(0);

    const list = minedListSchema.parse(await (await send("GET", "/bridge/mined")).json());
    expect(list.mined).toHaveLength(2);
    const due = dueResponseSchema.parse(await (await send("GET", "/reviews/due?limit=20")).json());
    const cards = due.cards.filter((c) => c.item.id === item(6));
    expect(cards.map((c) => c.template).sort()).toEqual(["audio_to_meaning", "hanzi_to_meaning"]);
    expect(cards.every((c) => c.item.context === "样例词1样例词2样例词6。")).toBe(true);

    // It now counts as met.
    const a = analysisSchema.parse(await (await send("POST", "/bridge/analyse", { text: "样例词6。" })).json());
    expect(a.counts.known).toBe(1);
  });

  it("counts the words of bands a placement showed as known (play-test fix C3)", async () => {
    const before = analysisSchema.parse(await (await send("POST", "/bridge/analyse", { text: "样例词7样例词8。" })).json());
    expect(before.counts.known).toBe(0);
    const bands = [
      { band: "1", correct: 6, total: 6, known: 1, bandSize: 300 },
      { band: "2", correct: 3, total: 6, known: 0.25, bandSize: 200 },
    ];
    await database.db
      .prepare("INSERT INTO assessment_runs (id, owner_id, edition_id, kind, hsk_band, rubric_version, started_at, finished_at, results_json, metadata_json) VALUES ('placement-test', 'owner', ?1, 'placement', '1', 'v', ?2, ?2, ?3, '{}')")
      .bind(SYNTHETIC_EDITION_ID, "2026-11-28T00:00:00.000Z", JSON.stringify({ placement: { bands, estimatedWords: 350, sampleSize: 12, suggestedBand: "2" } }))
      .run();
    const after = analysisSchema.parse(await (await send("POST", "/bridge/analyse", { text: "样例词7样例词8。" })).json());
    expect(after.counts).toEqual({ known: 2, syllabus: 0, outside: 0 });
    // Words of a band the placement didn't show as known stay new, and nothing is marked as mastered.
    const band2 = records.find((r) => r.level === "2");
    const other = analysisSchema.parse(await (await send("POST", "/bridge/analyse", { text: `${band2?.hanzi}。` })).json());
    expect(other.counts.syllabus).toBe(1);
    const mastery = await database.db.prepare("SELECT COUNT(*) AS n FROM mastery_states WHERE curriculum_item_id = ?1").bind(item(7)).first<{ n: number }>();
    expect(mastery?.n).toBe(0);
    await database.db.prepare("DELETE FROM assessment_runs WHERE id = 'placement-test'").run();
  });

  it("refuses a sentence without the word, and unknown items", async () => {
    expect((await send("POST", "/bridge/mined", { itemId: item(6), sentence: "样例词7。" })).status).toBe(400);
    expect((await send("POST", "/bridge/mined", { itemId: "nope", sentence: "样例词7。" })).status).toBe(404);
    expect((await send("POST", "/bridge/analyse", { text: "x".repeat(5001) })).status).toBe(400);
  });

  it("logs outside listening and reading, shows it on Progress, and lets an entry be removed", async () => {
    expect((await send("POST", "/bridge/input", { kind: "listening", minutes: 25, source: "A podcast" })).status).toBe(201);
    const created = await send("POST", "/bridge/input", { kind: "reading", minutes: 15, source: "A news site" });
    const { entry } = (await created.json()) as { entry: { id: string } };
    expect((await send("POST", "/bridge/input", { kind: "reading", minutes: 15, source: "x", day: "2999-01-01" })).status).toBe(400);

    let log = inputLogResponseSchema.parse(await (await send("GET", "/bridge/input")).json());
    expect(log.minutesThisWeek).toBe(40);
    expect(log.entries).toHaveLength(2);
    const progress = progressSummarySchema.parse(await (await send("GET", "/progress/summary?days=7")).json());
    expect(progress.outsideMinutes).toBe(40);

    expect((await send("DELETE", `/bridge/input/${entry.id}`)).status).toBe(200);
    expect((await send("DELETE", `/bridge/input/${entry.id}`)).status).toBe(404);
    log = inputLogResponseSchema.parse(await (await send("GET", "/bridge/input")).json());
    expect(log.minutesTotal).toBe(25);
  });
});
