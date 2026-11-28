import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server";
import { fakeTimedWords, NARRATION_PROMPTS, fluencyAttemptSchema, fluencySummarySchema } from "../../src/shared/fluency";
import { createTestDatabase, type TestDatabase } from "../helpers/d1";
import { z } from "zod";

let database: TestDatabase;
const app = createApp();
const send = (method: string, path: string, body?: unknown) =>
  app.request(`http://localhost/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }, { DB: database.db, APP_ENV: "development", DEV_AUTH_BYPASS: "true" });
const attemptResponse = z.object({ attempt: fluencyAttemptSchema });

const narration = (source: string, text = "我今天早上七点起床，然后吃了早饭。") => ({
  kind: "narration",
  taskId: crypto.randomUUID(),
  round: null,
  source,
  limitSeconds: 60,
  transcript: text,
  words: fakeTimedWords(text),
  audioSeconds: 12,
});

async function post(body: unknown) {
  const res = await send("POST", "/fluency/attempts", body);
  expect(res.status, await res.clone().text()).toBe(201);
  return attemptResponse.parse(await res.json()).attempt;
}

const summary = async () => fluencySummarySchema.parse(await (await send("GET", "/fluency")).json());

beforeAll(async () => {
  database = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await database.dispose();
});

beforeEach(async () => {
  await database.db.prepare("DELETE FROM fluency_attempts").run();
});

describe("speaking fluency (FR-040)", () => {
  it("measures a narration on the server and counts only a prompt's first answer", async () => {
    const first = await post(narration("morning"));
    expect(first.firstTry).toBe(true);
    expect(first.measures.characters).toBe(15);
    expect(first.measures.meanLengthOfRun).toBe(7.5);
    const again = await post(narration("morning"));
    expect(again.firstTry).toBe(false);

    let s = await summary();
    expect(s.attempts).toHaveLength(2);
    expect(s.recent).toBeNull();
    expect(s.trendSample).toEqual({ recent: 1, earlier: 0 });
    expect(s.unseenPrompts).not.toContain("morning");
    expect(s.unseenPrompts).toHaveLength(NARRATION_PROMPTS.length - 1);

    for (const p of NARRATION_PROMPTS.slice(1, 8)) await post(narration(p.id));
    s = await summary();
    expect(s.trendSample).toEqual({ recent: 5, earlier: 3 });
    expect(s.recent?.charsPerMinute).toBeGreaterThan(0);
    expect(s.earlier).not.toBeNull();
  });

  it("keeps a retelling's three rounds together with their time limits", async () => {
    const taskId = crypto.randomUUID();
    const round = (n: number, limitSeconds: number) => ({ kind: "retell", taskId, round: n, source: "story:abc", limitSeconds, transcript: "我们去公园。", words: fakeTimedWords("我们去公园。"), audioSeconds: 5 });
    await post(round(1, 120));
    await post(round(2, 90));
    await post(round(3, 60));
    const s = await summary();
    expect(s.attempts.filter((a) => a.taskId === taskId).map((a) => a.round).sort()).toEqual([1, 2, 3]);
    // Retellings never count toward the narration trend.
    expect(s.trendSample.recent).toBe(0);
    expect((await send("POST", "/fluency/attempts", round(2, 120))).status).toBe(400);
  });

  it("refuses audio, unknown prompts and mismatched rounds", async () => {
    expect((await send("POST", "/fluency/attempts", { ...narration("morning"), audio: "UklGR" })).status).toBe(400);
    expect((await send("POST", "/fluency/attempts", narration("not-a-prompt"))).status).toBe(400);
    expect((await send("POST", "/fluency/attempts", { ...narration("morning"), round: 1 })).status).toBe(400);
    expect((await send("POST", "/fluency/attempts", { ...narration("morning"), kind: "retell", round: null })).status).toBe(400);
    expect((await summary()).attempts).toHaveLength(0);
  });
});
