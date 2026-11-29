import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/server";
import { applyStatements } from "../../src/server/services/curriculum-import";
import { componentStatements } from "../../src/server/services/characters";
import { characterInfoSchema, characterListSchema, drillSchema, parseComponents } from "../../src/shared/characters";
import { SYNTHETIC_EDITION_ID } from "../../src/shared/curriculum";
import { SYNTHETIC_COMPONENTS_TEXT } from "../fixtures/synthetic-components";
import { makeSyntheticRecords, toCsv } from "../fixtures/synthetic-vocab";
import { createTestDatabase, type TestDatabase } from "../helpers/d1";
import { prepare, sourceFile } from "../helpers/import";

// SYNTHETIC vocabulary ("样例词" + number) and test component lines: not HSK content, not the real file.
let database: TestDatabase;
const app = createApp();
const send = (method: string, path: string, body?: unknown) =>
  app.request(`http://localhost/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }, { DB: database.db, APP_ENV: "development", DEV_AUTH_BYPASS: "true" });
const get = async (path: string) => {
  const res = await send("GET", path);
  expect(res.status, await res.clone().text()).toBe(200);
  return res.json();
};

beforeAll(async () => {
  database = await createTestDatabase();
  const vocab = prepare([sourceFile("all.csv", toCsv(makeSyntheticRecords()))]);
  if (!vocab.ok) throw new Error("vocab fixture rejected");
  await applyStatements(database.db, vocab.statements);
  // Three extra placeholder words sharing 样's sound, and a character entry for 样.
  const extra = [
    [90001, "vocab", "羊", "yáng"],
    [90002, "vocab", "洋", "yáng"],
    [90003, "vocab", "养", "yǎng"],
    [90010, "character", "样", null],
  ] as const;
  for (const [source, type, hanzi, pinyin] of extra) {
    await database.db
      .prepare("INSERT INTO curriculum_items (id, edition_id, source_id, item_type, hsk_band, hanzi, pinyin) VALUES (?1, ?2, ?3, ?4, '6', ?5, ?6)")
      .bind(`${SYNTHETIC_EDITION_ID}:${type}:${source}`, SYNTHETIC_EDITION_ID, source, type, hanzi, pinyin)
      .run();
  }
  await database.db
    .prepare("INSERT INTO mastery_states (owner_id, curriculum_item_id, skill, state, first_seen_at, updated_at) SELECT 'owner', id, 'reading', 'introduced', '2026-11-01', '2026-11-01' FROM curriculum_items WHERE item_type = 'vocab' AND source_id IN (1, 2, 3)")
    .run();
}, 60_000);

afterAll(async () => {
  await database.dispose();
});

describe("the character system (FR-041)", () => {
  it("lists syllabus characters by use, and says when components aren't imported", async () => {
    const list = characterListSchema.parse(await get("/characters?limit=5"));
    expect(list.synthetic).toBe(true);
    expect(list.componentsImported).toBe(false);
    expect(list.items.slice(0, 3).map((c) => c.char).sort()).toEqual(["例", "样", "词"]);
    expect(list.items[0]?.met).toBe(true);
    expect(list.total).toBe(8);
    const info = characterInfoSchema.parse(await get(`/characters/${encodeURIComponent("样")}`));
    expect(info.components).toBeNull();
    expect(info.componentsImported).toBe(false);
  });

  it("shows parts, the sound series and sound-alikes once components are imported", async () => {
    const { records } = parseComponents(SYNTHETIC_COMPONENTS_TEXT);
    await applyStatements(database.db, componentStatements(SYNTHETIC_EDITION_ID, records, { name: "dictionary.txt", sha256: "c".repeat(64) }, "2026-11-28T00:00:00.000Z"));
    const manifest = await database.db.prepare("SELECT rights_note FROM source_manifests WHERE dataset_kind = 'components'").first<{ rights_note: string }>();
    expect(manifest?.rights_note).toMatch(/LGPL/);

    const info = characterInfoSchema.parse(await get(`/characters/${encodeURIComponent("样")}`));
    expect(info.pinyin).toEqual(["yàng"]);
    expect(info.components).toMatchObject({ decomposition: "⿰木羊", phonetic: "羊", semantic: "木", radical: "木" });
    expect(info.components?.parts).toEqual([
      { char: "木", pinyin: ["mù"] },
      { char: "羊", pinyin: ["yáng"] },
    ]);
    expect(info.series.map((s) => s.char).sort()).toEqual(["养", "洋", "羊"].sort());
    expect(info.homophones.map((s) => s.char).sort()).toEqual(["养", "洋", "羊"].sort());
    expect(info.metWords.map((w) => w.hanzi).sort()).toEqual(["样例词1", "样例词2", "样例词3"]);
    expect(info.itemId).toBe(`${SYNTHETIC_EDITION_ID}:character:90010`);
    expect(info.wordsUsing).toBeGreaterThan(10_000);

    // 羊 is the sound part of others: they are its series.
    const sheep = characterInfoSchema.parse(await get(`/characters/${encodeURIComponent("羊")}`));
    expect(sheep.series.map((s) => s.char).sort()).toEqual(["养", "样", "洋"].sort());

    expect((await send("GET", `/characters/${encodeURIComponent("龘")}`)).status).toBe(404);
    expect((await send("GET", "/characters/ab")).status).toBe(400);
  });

  it("drills homophones on met words and records answers as practice, not recall", async () => {
    const drill = drillSchema.parse(await get("/characters/drill"));
    expect(drill.questions.length).toBeGreaterThan(0);
    const q = drill.questions[0];
    expect(q?.answer).toBe("样");
    expect(q?.options).toContain("样");
    expect(q?.word.startsWith("样例词")).toBe(true);

    const res = await send("POST", "/characters/drill", { answers: [{ word: "样例词1", answer: "样", chosen: "洋" }, { word: "样例词2", answer: "例", chosen: "例" }] });
    expect(res.status).toBe(201);
    // 例 has no character entry in this edition, so only 样's answer is recorded.
    expect(await res.json()).toEqual({ recorded: 1, correct: 1 });
    const row = await database.db.prepare("SELECT success, is_qualifying_recall, skill, score_source FROM practice_attempts WHERE assessment_type = 'homophone_choice'").first();
    expect(row).toEqual({ success: 0, is_qualifying_recall: 0, skill: "reading", score_source: "rubric" });

    expect((await send("POST", "/characters/drill", { answers: [{ word: "样例词1", answer: "洋", chosen: "洋" }] })).status).toBe(400);
  });
});
