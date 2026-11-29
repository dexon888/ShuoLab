import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Measures } from "../../src/shared/measures";
import { emptyProgress, json, renderApp } from "./render";

const weeks = Array.from({ length: 12 }, (_, i) => ({ weekEnd: `2026-09-${String(i + 1).padStart(2, "0")}`, recalled: i * 3 }));

const measures: Measures = {
  vocabulary: { weeks, placements: [{ at: "2026-11-20T10:00:00.000Z", estimatedWords: 640, sampleSize: 42 }] },
  writing: {
    rubricVersion: "writing-rubric-v1",
    tasks: 9,
    recent: { share: 0.75, chars: 31, grammarShare: 0.8, sample: 5 },
    earlier: { share: 0.5, chars: 18, grammarShare: null, sample: 4 },
  },
};

describe("measurement on Progress (FR-043)", () => {
  it("shows vocabulary size by week beside placement estimates, and the writing rubric trend", async () => {
    renderApp("/progress", {
      "/api/v1/progress/summary?days=30": () => json(emptyProgress(30)),
      "/api/v1/progress/measures": () => json(measures),
    });
    const vocab = within(await screen.findByRole("region", { name: "Vocabulary size" }));
    expect(vocab.getByText(/syllabus words recalled at least once/)).toHaveTextContent("33 syllabus words recalled at least once");
    expect(vocab.getByRole("table")).toBeInTheDocument();
    expect(vocab.getByRole("listitem")).toHaveTextContent("2026-11-20: about 640 words, from 42 questions");

    const writing = within(screen.getByRole("region", { name: "Writing" }));
    expect(writing.getByText(/Last 5 written tasks/)).toHaveTextContent("75% of the rubric, 31 characters on average, the planned pattern used in 80%");
    expect(writing.getByText(/The 4 tasks before/)).toHaveTextContent("50% of the rubric, 18 characters on average.");
    expect(writing.getByText(/measures form, not whether the Chinese is correct/)).toBeInTheDocument();
  });

  it("says when there isn't enough writing yet", async () => {
    renderApp("/progress", {
      "/api/v1/progress/summary?days=30": () => json(emptyProgress(30)),
      "/api/v1/progress/measures": () => json({ ...measures, writing: { rubricVersion: "writing-rubric-v1", tasks: 2, recent: null, earlier: null } }),
    });
    const writing = within(await screen.findByRole("region", { name: "Writing" }));
    expect(writing.getByText("Insufficient evidence: 2 written tasks of the 3 needed.")).toBeInTheDocument();
  });
});
