import { expect, test } from "@playwright/test";

// Timed narration with the stand-in speech engine (FR-040): it never opens the
// microphone and "says" a scripted text with fixed timings.

test("timed narration: talk, stop, and see speech rate, runs and pauses (FR-040)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() => {
    (window as unknown as { __shuolabFakeSpeech: unknown }).__shuolabFakeSpeech = { narrations: [{ text: "我今天早上七点起床，然后吃了早饭。" }] };
  });
  await page.goto("/fluency");
  await expect(page.getByRole("heading", { level: 1, name: /Speaking fluency/ })).toBeVisible();
  const narration = page.getByRole("region", { name: "Timed narration" });
  await narration.getByRole("button", { name: "Start talking" }).click();
  await expect(narration.getByRole("timer")).toContainText("left");
  await narration.getByRole("button", { name: "Stop" }).click();

  const result = narration.getByRole("status");
  await expect(result.getByText("我今天早上七点起床，然后吃了早饭。")).toBeVisible();
  await expect(result.getByText("Speech rate")).toBeVisible();
  await expect(result.getByText("characters between pauses")).toBeVisible();
  // 15 characters with one pause: two runs of 7.5.
  await expect(result.getByText("7.5", { exact: true })).toBeVisible();

  const summary = await (await page.request.get("/api/v1/fluency")).json();
  expect(summary.attempts.length).toBeGreaterThanOrEqual(1);
  expect(summary.attempts[0].measures.characters).toBe(15);

  // Retelling needs a finished story first.
  await expect(page.getByRole("region", { name: "Retell a story" }).getByRole("link", { name: "Finish a story" })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(width, "sideways scroll").toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
