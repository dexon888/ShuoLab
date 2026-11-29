import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { CharacterInfo } from "../../src/shared/characters";
import { json, renderApp } from "./render";

const info: CharacterInfo = {
  char: "样",
  pinyin: ["yàng"],
  components: { decomposition: "⿰木羊", parts: [{ char: "木", pinyin: ["mù"] }, { char: "羊", pinyin: ["yáng"] }], radical: "木", etymologyType: "pictophonetic", hint: "tree", phonetic: "羊", semantic: "木" },
  componentsImported: true,
  wordsUsing: 12,
  band: "1",
  metWords: [{ hanzi: "一样", pinyin: "yíyàng" }],
  series: [{ char: "洋", pinyin: ["yáng"], band: "3", met: false }],
  homophones: [{ char: "养", pinyin: ["yǎng"], band: "4", met: true }],
  itemId: "e:character:1",
};

const list = { total: 2, met: 1, componentsImported: true, synthetic: false, items: [{ char: "样", words: 12, band: "1", met: true, pinyin: ["yàng"] }, { char: "洋", words: 3, band: "3", met: false, pinyin: ["yáng"] }] };

describe("characters (FR-041)", () => {
  it("shows a character's parts, sound series and sound-alikes", async () => {
    renderApp(`/characters/${encodeURIComponent("样")}`, { [`/api/v1/characters/${encodeURIComponent("样")}`]: () => json(info) });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("样yàng");
    const parts = within(screen.getByRole("region", { name: "What it's made of" }));
    expect(parts.getByText("sound part")).toBeInTheDocument();
    expect(parts.getByText("meaning part")).toBeInTheDocument();
    expect(parts.getByText(/A sound-and-meaning character/)).toBeInTheDocument();
    expect(parts.getByText(/Make Me a Hanzi \(LGPL-3.0/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "In the syllabus" })).getByText(/Used in 12 syllabus words, first at HSK 1/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Same sound part" })).getByRole("link", { name: "洋" })).toHaveAttribute("href", `/characters/${encodeURIComponent("洋")}`);
    expect(within(screen.getByRole("region", { name: "Sounds the same" })).getByText(/HSK 4, met/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Its syllabus entry" })).toHaveAttribute("href", "/curriculum/item/e%3Acharacter%3A1");
  });

  it("runs the homophone drill and sends the answers", async () => {
    const sent: unknown[] = [];
    renderApp("/characters", {
      "/api/v1/characters?limit=100&offset=0": () => json(list),
      "/api/v1/characters/drill": () => json({ questions: [{ word: "一样", pinyin: "yíyàng", index: 1, options: ["洋", "样", "养"], answer: "样" }, { word: "海洋", pinyin: "hǎiyáng", index: 1, options: ["羊", "洋", "样"], answer: "洋" }] }),
      "POST /api/v1/characters/drill": (init) => {
        sent.push(JSON.parse(String(init?.body)));
        return json({ recorded: 2, correct: 1 }, 201);
      },
    });
    const byUse = within(await screen.findByRole("region", { name: "By use" }));
    expect(await byUse.findByText(/2 characters in syllabus words; you have met 1/)).toBeInTheDocument();

    const drill = within(screen.getByRole("region", { name: "Which character?" }));
    await userEvent.click(drill.getByRole("button", { name: "Start" }));
    expect(await drill.findByText("一＿")).toBeInTheDocument();
    await userEvent.click(drill.getByRole("button", { name: "样" }));
    expect(await drill.findByText("海＿")).toBeInTheDocument();
    await userEvent.click(drill.getByRole("button", { name: "羊" }));
    expect(await drill.findByText("1 of 2 right")).toBeInTheDocument();
    expect(sent[0]).toEqual({ answers: [{ word: "一样", answer: "样", chosen: "样" }, { word: "海洋", answer: "洋", chosen: "羊" }] });
  });
});
