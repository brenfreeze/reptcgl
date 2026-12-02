import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const REAL = readFileSync(path.join(__dirname, "..", "fixtures", "real-001.txt"), "utf8");

async function load(page: Page) {
  await page.goto("/replay");
  const dialog = page.getByRole("dialog", { name: "Paste a battle log" });
  await dialog.getByRole("textbox", { name: "Battle log text" }).fill(REAL);
  await dialog.getByRole("button", { name: "Replay log" }).click();
  await expect(dialog).toBeHidden();
}

test("home page shows the three steps to get a log", async ({ page }) => {
  await page.goto("/");
  const steps = page.getByRole("list", { name: "How to get a battle log" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("Hide IDs");
  await expect(steps.nth(1)).toContainText("Export");
  await expect(steps.nth(2)).toContainText("Paste it here");
});

test("save keeps the log in this browser and the home page reopens it", async ({ page }) => {
  await load(page);
  const save = page.getByRole("button", { name: "Save", exact: true });
  await save.click();
  const saved = page.getByRole("button", { name: "Saved", exact: true });
  await expect(saved).toHaveAttribute("aria-pressed", "true");

  await page.goto("/");
  const list = page.getByTestId("saved-list");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("PedroMZFC vs brenfreeze");
  await expect(list).toContainText("brenfreeze won");
  await list
    .getByRole("button", { name: /PedroMZFC vs brenfreeze/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/replay$/);
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

  // Unsave from the header, then it's gone from home.
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("saved-list")).toHaveCount(0);
});

test("a share link carries the whole log and opens the same game", async ({ page, browser }) => {
  await load(page);
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page).toHaveURL(/\/replay#log=v1\.[A-Za-z0-9_-]+$/);
  const url = page.url();
  expect(url.length).toBeLessThan(3000);

  // A fresh browser context: nothing in memory or storage, only the link.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(url);
  await expect(other.getByRole("dialog", { name: "Paste a battle log" })).toHaveCount(0);
  await expect(other.getByRole("region", { name: "Battle log" })).toBeVisible();
  await other.keyboard.press("End");
  await expect(other.getByTestId("winner")).toHaveText("brenfreeze wins");
  await ctx.close();
});

test("loading another log drops the share fragment", async ({ page }) => {
  await load(page);
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page).toHaveURL(/#log=/);
  await page.getByRole("button", { name: "Paste a log" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste a battle log" });
  await dialog.getByRole("button", { name: "Load sample" }).click();
  await expect(page).toHaveURL(/\/replay$/);
});

test("a damaged share link says so in the paste dialog", async ({ page }) => {
  await page.goto("/replay#log=v1.not-a-real-payload");
  const dialog = page.getByRole("dialog", { name: "Paste a battle log" });
  await expect(dialog.getByRole("alert")).toContainText("share link is damaged");
});
