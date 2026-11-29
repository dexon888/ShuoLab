import { expect, test } from "@playwright/test";

// The bridge to real Mandarin (FR-042) against the real Worker. This database
// has no curriculum imported, so a text can't be checked; the input log works.

test("real Mandarin: a text needs the vocabulary; outside input is logged and removed (FR-042)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("status of 503")) errors.push(m.text());
  });
  await page.goto("/bridge");
  await expect(page.getByRole("heading", { level: 1, name: /Real Mandarin/ })).toBeVisible();

  const check = page.getByRole("region", { name: "Check a text" });
  await check.getByLabel("Chinese text").fill("我们今天去公园。");
  await check.getByRole("button", { name: "Check the text" }).click();
  await expect(check.getByRole("alert")).toContainText("Import the HSK vocabulary first");

  const log = page.getByRole("region", { name: "Outside listening and reading" });
  const source = `Podcast ${test.info().project.name}`;
  await log.getByLabel("Minutes").fill("25");
  await log.getByLabel("Source").fill(source);
  await log.getByRole("button", { name: "Log it" }).click();
  await expect(log.getByText(source, { exact: true })).toBeVisible();
  await log.getByRole("button", { name: new RegExp(`Remove ${source}`) }).click();
  await expect(log.getByText(source, { exact: true })).toHaveCount(0);

  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(width, "sideways scroll").toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
