import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Analysis } from "../../src/shared/bridge";
import { json, renderApp } from "./render";

const analysis: Analysis = {
  synthetic: false,
  counts: { known: 3, syllabus: 2, outside: 1 },
  coverage: 0.5,
  sentences: [
    [
      { t: "我们", kind: "known" },
      { t: "今天", kind: "syllabus" },
      { t: "去", kind: "known" },
      { t: "。", kind: "other" },
    ],
    [
      { t: "龘", kind: "outside" },
      { t: "公园", kind: "syllabus" },
      { t: "好", kind: "known" },
    ],
  ],
  newWords: [
    { itemId: "e:vocab:1", hanzi: "今天", pinyin: "jīntiān", band: "1", meaning: "today", count: 1, sentence: "我们今天去。" },
    { itemId: "e:vocab:2", hanzi: "公园", pinyin: "gōngyuán", band: "2", meaning: null, count: 1, sentence: "龘公园好" },
  ],
  oneAway: [{ sentence: "我们今天去。", itemId: "e:vocab:1" }],
  outside: [{ t: "龘", count: 1 }],
};

const emptyLog = { entries: [], minutesThisWeek: 0, minutesTotal: 0 };

describe("real Mandarin (FR-042)", () => {
  it("checks a pasted text and adds a word with its sentence", async () => {
    const sent: unknown[] = [];
    renderApp("/bridge", {
      "/api/v1/bridge/mined": () => json({ mined: [] }),
      "/api/v1/bridge/input": () => json(emptyLog),
      "POST /api/v1/bridge/analyse": (init) => {
        sent.push(JSON.parse(String(init?.body)));
        return json(analysis);
      },
      "POST /api/v1/bridge/mined": (init) => {
        sent.push(JSON.parse(String(init?.body)));
        return json({ mined: { id: "m", itemId: "e:vocab:1", hanzi: "今天", sentence: "我们今天去。", source: "A blog", createdAt: "2026-11-28T00:00:00.000Z" }, cardsCreated: 2 }, 201);
      },
    });
    const section = within(await screen.findByRole("region", { name: "Check a text" }));
    await userEvent.type(section.getByLabelText("Chinese text"), "我们今天去。龘公园好");
    await userEvent.type(section.getByLabelText("Where it's from (optional)"), "A blog");
    await userEvent.click(section.getByRole("button", { name: "Check the text" }));

    expect(await section.findByText("50% known")).toBeInTheDocument();
    expect(section.getByText(/3 of 6 words are ones you have met; 2 are syllabus words/)).toBeInTheDocument();
    expect(section.getByRole("heading", { name: "One new word away" })).toBeInTheDocument();
    expect(section.getByRole("link", { name: "公园" })).toHaveAttribute("href", "/curriculum/item/e%3Avocab%3A2");
    expect(section.getByText(/Outside the syllabus/)).toHaveTextContent("龘");
    expect(sent[0]).toEqual({ text: "我们今天去。龘公园好" });

    await userEvent.click(section.getByRole("button", { name: "Add 今天" }));
    expect(await section.findByText("Added: 2 review cards, due now.")).toBeInTheDocument();
    expect(sent[1]).toEqual({ itemId: "e:vocab:1", sentence: "我们今天去。", source: "A blog" });
  });

  it("logs outside input and lists it", async () => {
    let log = emptyLog;
    const posted: unknown[] = [];
    renderApp("/bridge", {
      "/api/v1/bridge/mined": () => json({ mined: [] }),
      "/api/v1/bridge/input": () => json(log),
      "POST /api/v1/bridge/input": (init) => {
        const body = JSON.parse(String(init?.body)) as { kind: "listening"; minutes: number; source: string };
        posted.push(body);
        const entry = { id: "i1", ...body, day: "2026-11-28", createdAt: "2026-11-28T00:00:00.000Z" };
        log = { entries: [entry] as never, minutesThisWeek: body.minutes, minutesTotal: body.minutes };
        return json({ entry }, 201);
      },
    });
    const section = within(await screen.findByRole("region", { name: "Outside listening and reading" }));
    const minutes = section.getByLabelText("Minutes");
    await userEvent.clear(minutes);
    await userEvent.type(minutes, "35");
    await userEvent.type(section.getByLabelText("Source"), "A podcast");
    await userEvent.click(section.getByRole("button", { name: "Log it" }));
    expect(await section.findByText("A podcast")).toBeInTheDocument();
    expect(posted[0]).toEqual({ kind: "listening", minutes: 35, source: "A podcast" });
    expect(section.getByRole("button", { name: "Remove A podcast on 2026-11-28" })).toBeInTheDocument();
  });
});
