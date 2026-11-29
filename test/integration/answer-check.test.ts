import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FakeTutorProvider } from "../../src/server/providers/fake";
import { ProviderError } from "../../src/server/providers/types";
import { buildAnswerCheckInstructions, reviewAnswer } from "../../src/server/services/answer-check";
import type { SessionPlan } from "../../src/shared/session";
import { createTestDatabase, type TestDatabase } from "../helpers/d1";

// The local stand-in tutor, scripted per test: no model is called.
let database: TestDatabase;
const session = { id: "00000000-0000-4000-8000-0000000000c4", plan: { targetBand: "2" } as unknown as SessionPlan };
const task = { zh: "说说你的照片。", en: "Talk about your photo." };
const scripted = (body: unknown) => new FakeTutorProvider({ respond: () => JSON.stringify(body) });

beforeAll(async () => {
  database = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await database.dispose();
});

describe("the tutor's review of an answer (play-test fix C4)", () => {
  it("keeps corrections that quote the learner's words, and the natural version", async () => {
    const provider = scripted({
      corrections: [
        { original: "一个照片", corrected: "一张照片", note_en: "Photos take the measure word 张." },
        { original: "我很喜欢它了", corrected: "我很喜欢它", note_en: "No 了 with a lasting state." },
        { original: "something they never wrote", corrected: "x", note_en: null },
        { original: "照片", corrected: "照片", note_en: "unchanged" },
      ],
      natural_version_zh: "这是一张照片，我很喜欢它。",
    });
    const review = await reviewAnswer(database.db, provider, session, task, "这是一个照片，我很喜欢它了。");
    expect(review).toEqual({
      corrections: [
        { original: "一个照片", corrected: "一张照片", noteEn: "Photos take the measure word 张." },
        { original: "我很喜欢它了", corrected: "我很喜欢它", noteEn: "No 了 with a lasting state." },
      ],
      natural: "这是一张照片，我很喜欢它。",
      standIn: true,
    });
    expect(provider.requests[0]?.instructions).toContain("HSK 2");
    expect(provider.requests[0]?.messages).toEqual([{ role: "user", content: "这是一个照片，我很喜欢它了。" }]);
  });

  it("gives no review for no provider, too little Chinese, an unusable reply or a failure", async () => {
    expect(await reviewAnswer(database.db, undefined, session, task, "这是我的照片。")).toBeNull();
    expect(await reviewAnswer(database.db, scripted({ corrections: [], natural_version_zh: null }), session, task, "photo")).toBeNull();
    expect(await reviewAnswer(database.db, scripted({ nope: true }), session, task, "这是我的照片。")).toBeNull();
    const failing = new FakeTutorProvider({
      respond: () => {
        throw new ProviderError("network");
      },
    });
    expect(await reviewAnswer(database.db, failing, session, task, "这是我的照片。")).toBeNull();
  });

  it("asks for real errors only, quoted exactly, with homophones named", () => {
    const text = buildAnswerCheckInstructions({ targetBand: null }, task);
    expect(text).toContain("在/再");
    expect(text).toContain("exactly as written");
    expect(text).not.toContain("HSK");
  });
});
