import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { isParseError, parseReplay } from "../../src/lib/replay";

const REAL = readFileSync(path.join(__dirname, "..", "fixtures", "real-002.txt"), "utf8");
const parsed = parseReplay(REAL);
if (isParseError(parsed)) throw new Error(parsed.error);
const stepOf = (text: string) => {
  const s = parsed.steps.find((x) => x.text === text);
  if (!s) throw new Error(`no step: ${text}`);
  return s.index;
};

async function load(page: Page) {
  await page.goto("/replay");
  const dialog = page.getByRole("dialog", { name: "Paste a battle log" });
  await dialog.getByRole("textbox", { name: "Battle log text" }).fill(REAL);
  await dialog.getByRole("button", { name: "Replay log" }).click();
  await expect(dialog).toBeHidden();
}
const row = (page: Page, n: number) =>
  page.getByRole("region", { name: "Battle log" }).locator(`[data-step="${n}"]`);

test("opponent read sheet follows the cursor", async ({ page }) => {
  await load(page);
  // Only the hidden-hand player (not the log owner) gets the button.
  const btn = page.getByRole("button", { name: /Hand ≈/ });
  await expect(btn).toHaveCount(1);
  await expect(page.getByText(/Hand ≈/)).toHaveCount(2);

  await row(page, stepOf("asandy0 drew Steven's Beldum.")).click();
  await btn.click();
  const dialog = page.getByRole("dialog", { name: "asandy0 — what we know" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByTestId("read-hand").locator('[data-card="Steven\'s Beldum"]'),
  ).toHaveCount(1);
  await expect(dialog.getByTestId("read-hidden")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await row(page, stepOf("asandy0 played Steven's Beldum to the Bench.")).click();
  await btn.click();
  await expect(
    dialog.getByTestId("read-hand").locator('[data-card="Steven\'s Beldum"]'),
  ).toHaveCount(0);
  await expect(
    dialog.getByTestId("read-hidden").locator('[data-card="Steven\'s Beldum"]'),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
