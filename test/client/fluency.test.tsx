import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SpeechTokenSource } from "../../src/client/speech/token";
import type { AssessmentOutcome, NarrationOutcome, RecognitionOutcome, SpeakOutcome, SpeechEngine } from "../../src/client/speech/types";
import type { SpeechEnvironment } from "../../src/client/speech/useVoice";
import type { MeResponse } from "../../src/shared/api";
import { fakeTimedWords, fluencyMeasures, type FluencySummary } from "../../src/shared/fluency";
import { emptyProgress, json, renderApp, savedSettings } from "./render";

const TEXT = "我今天早上七点起床，然后吃了早饭。";

/** Talks until stopped, then returns the scripted words. */
class NarratingEngine implements SpeechEngine {
  readonly real = true;
  limits: number[] = [];
  async narrate(signal: AbortSignal, maxSeconds: number): Promise<NarrationOutcome> {
    this.limits.push(maxSeconds);
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    return { kind: "narrated", transcript: TEXT, words: fakeTimedWords(TEXT), audioSeconds: 9 };
  }
  async assess(): Promise<AssessmentOutcome> {
    return { kind: "cancelled" };
  }
  async synthesize(text: string): Promise<{ audio: ArrayBuffer; characters: number }> {
    return { audio: new ArrayBuffer(0), characters: text.length };
  }
  async recognize(): Promise<RecognitionOutcome> {
    return { kind: "cancelled" };
  }
  async speak(text: string): Promise<SpeakOutcome> {
    return { characters: text.length, played: true };
  }
}

const me: MeResponse = {
  owner: { email: null, authMode: "dev-bypass" },
  settings: savedSettings(),
  providers: [{ id: "speech", vendor: "Azure AI Speech", mode: "live", model: null, setupHint: null }],
  curriculumImported: true,
  version: "test",
};

function environment(engine: SpeechEngine, recognitionSeconds = 0): SpeechEnvironment {
  const allowance = { month: "2026-11", recognitionSeconds, recognitionLimitSeconds: 18000, synthesisChars: 0, synthesisLimitChars: 500000, recognitionAvailable: true, synthesisAvailable: true };
  const fetchToken = vi.fn(async () => ({ token: "t", region: "eastus", expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(), mock: false, allowance }));
  return { canRecord: () => true, createEngine: () => engine, createTokenSource: () => new SpeechTokenSource(fetchToken) };
}

const empty: FluencySummary = { attempts: [], recent: null, earlier: null, trendSample: { recent: 0, earlier: 0 }, unseenPrompts: ["family", "weekend"] };

describe("speaking fluency (FR-040)", () => {
  it("runs a timed narration on a new prompt and shows its measures", async () => {
    const engine = new NarratingEngine();
    const posted: Record<string, unknown>[] = [];
    renderApp(
      "/fluency",
      {
        "/api/v1/me": () => json(me),
        "/api/v1/fluency": () => json(empty),
        "/api/v1/stories": () => json({ stories: [], minutesThisWeek: 0, minutesTotal: 0 }),
        "POST /api/v1/speech/usage": () => json({ recorded: true }, 201),
        "POST /api/v1/fluency/attempts": (init) => {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          posted.push(body);
          return json(
            {
              attempt: { id: "a", kind: "narration", taskId: body.taskId, round: null, source: body.source, limitSeconds: body.limitSeconds, transcript: TEXT, measures: fluencyMeasures(fakeTimedWords(TEXT)), firstTry: true, attemptedAt: "2026-11-28T00:00:00.000Z" },
            },
            201,
          );
        },
      },
      { speech: environment(engine) },
    );
    const section = within(await screen.findByRole("region", { name: "Timed narration" }));
    expect(section.getByText("说说你的家人。")).toBeInTheDocument();
    expect(section.getByText(/A new prompt: this one counts/)).toBeInTheDocument();
    await userEvent.click(section.getByLabelText("90 seconds"));
    await userEvent.click(section.getByRole("button", { name: "Start talking" }));
    await userEvent.click(await section.findByRole("button", { name: "Stop" }));

    const result = within(await section.findByRole("status"));
    expect(result.getByText(TEXT)).toBeInTheDocument();
    expect(result.getByText("Speech rate")).toBeInTheDocument();
    expect(result.getByText(String(fluencyMeasures(fakeTimedWords(TEXT)).charsPerMinute))).toBeInTheDocument();
    expect(result.getByText("characters between pauses")).toBeInTheDocument();
    expect(engine.limits).toEqual([90]);
    expect(posted[0]).toMatchObject({ kind: "narration", source: "family", limitSeconds: 90, round: null, transcript: TEXT });
    expect(Object.keys(posted[0] ?? {})).not.toContain("audio");
    expect(screen.getByRole("link", { name: "Finish a story" })).toHaveAttribute("href", "/stories");
  });

  it("refuses a narration longer than the recognition left this month", async () => {
    const engine = new NarratingEngine();
    renderApp("/fluency", { "/api/v1/me": () => json(me), "/api/v1/fluency": () => json(empty), "/api/v1/stories": () => json({ stories: [], minutesThisWeek: 0, minutesTotal: 0 }) }, { speech: environment(engine, 18000 - 30) });
    const section = within(await screen.findByRole("region", { name: "Timed narration" }));
    await userEvent.click(section.getByRole("button", { name: "Start talking" }));
    expect(await section.findByRole("alert")).toHaveTextContent("Not enough of this month's free speech recognition is left");
    expect(engine.limits).toEqual([]);
  });

  it("shows recent narration measures on Progress", async () => {
    const m = fluencyMeasures(fakeTimedWords(TEXT));
    renderApp("/progress", {
      "/api/v1/progress/summary?days=30": () => json(emptyProgress(30)),
      "/api/v1/fluency": () => json({ ...empty, attempts: [{ id: "a", kind: "narration", taskId: "t", round: null, source: "family", limitSeconds: 60, transcript: TEXT, measures: m, firstTry: true, attemptedAt: "2026-11-28T00:00:00.000Z" }], recent: m, trendSample: { recent: 3, earlier: 0 } }),
    });
    expect(await screen.findByRole("heading", { name: "Speaking fluency" })).toBeInTheDocument();
    expect(screen.getByText("Your last 3 narrations on new prompts:")).toBeInTheDocument();
    const section = within(screen.getByRole("region", { name: "Speaking fluency" }));
    expect(section.getByText("Speech rate")).toBeInTheDocument();
    expect(section.getByText(String(m.charsPerMinute))).toBeInTheDocument();
  });
});
