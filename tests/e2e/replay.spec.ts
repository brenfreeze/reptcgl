import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { isParseError, parseReplay, type Replay } from "../../src/lib/replay";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "..", "fixtures", name), "utf8");
const SAMPLE = fixture("sample-battle.txt");
const REAL = fixture("real-001.txt");

function parse(text: string): Replay {
  const r = parseReplay(text);
  if (isParseError(r)) throw new Error(r.error);
  return r;
}
const replay = parse(SAMPLE);
const LAST = replay.steps.length - 1;

const slider = (page: Page) => page.locator('[role="slider"]');
const value = async (page: Page) => Number(await slider(page).getAttribute("aria-valuenow"));

async function loadSample(page: Page) {
  await page.goto("/replay");
  await expect(page.getByRole("dialog", { name: "Paste a battle log" })).toBeVisible();
  await page.getByRole("button", { name: "Load sample" }).click();
  await expect(page.getByRole("dialog", { name: "Paste a battle log" })).toBeHidden();
  await expect(page.getByTestId("rail")).toBeVisible();
}

const turnCount = (page: Page, player: string) =>
  page.locator(`[data-testid="turn-count"][data-player="${player}"]`);

const sectionOrder = (page: Page, a: string, b: string) =>
  page
    .locator(`section[aria-label="${a}"], section[aria-label="${b}"]`)
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

async function globalPaste(page: Page, text: string) {
  await page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    document.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, text);
}

test("sample flow", async ({ page }) => {
  await loadSample(page);
  await expect(turnCount(page, "TidePool88")).toHaveText("Turn 1");
  await expect(turnCount(page, "Rowan_K")).toHaveText("Turn —");
  await expect(page.getByTestId("caption")).toContainText("TidePool88");

  await page.keyboard.press("End");
  await expect(page.getByTestId("winner")).toContainText("Rowan_K wins");
  await expect(page.getByTestId("position")).toHaveText(`Step ${LAST} / ${LAST}`);

  const prevStart = [...replay.turnStarts].reverse().find((i) => i < LAST)!;
  const prevPlayer = replay.steps[prevStart]!.state.turn.player!;
  const prevTurn = replay.turnStarts.filter((i) => {
    const a = replay.steps[i]!.action;
    return i <= prevStart && a.type === "turnStart" && a.player === prevPlayer;
  }).length;
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(prevStart));
  await expect(turnCount(page, prevPlayer)).toHaveText(`Turn ${prevTurn}`);

  const idx = replay.steps.findIndex((s) => s.text.includes("Burning Darkness"));
  expect(idx).toBeGreaterThan(0);
  const row = page.getByRole("region", { name: "Battle log" }).locator(`[data-step="${idx}"]`);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByTestId("caption")).toHaveText(replay.steps[idx]!.text);
  await expect(row).toHaveAttribute("aria-current", "step");

  const discardBtn = page
    .locator('section[aria-label="Rowan_K"]')
    .getByRole("button", { name: /^Discard \d+/ });
  const n = Number(/Discard (\d+)/.exec((await discardBtn.textContent()) ?? "")![1]);
  await discardBtn.click();
  const pile = page.getByRole("dialog", { name: "Rowan_K · Discard pile" });
  await expect(pile).toBeVisible();
  // Cards are split across the Pokémon / Trainer / Energy tabs; unnamed cards are a separate note.
  let sum = 0;
  for (const tab of ["Pokémon", "Trainer", "Energy"]) {
    await pile.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
    const items = await pile.getByRole("tabpanel").getByRole("listitem").allTextContents();
    sum += items.reduce((acc, t) => acc + Number(/×\s*(\d+)/.exec(t)?.[1] ?? 0), 0);
  }
  const note = await pile.getByText(/not named in log/).allTextContents();
  sum += note.reduce((acc, t) => acc + Number(/^(\d+)/.exec(t)?.[1] ?? 0), 0);
  expect(sum).toBe(n);
  await page.keyboard.press("Escape");
  await expect(pile).toBeHidden();
});

test("keyboard", async ({ page }) => {
  await loadSample(page);
  const start = await value(page);
  await page.keyboard.press("ArrowRight");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(start + 1));
  await page.keyboard.press("ArrowLeft");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(start));
  await page.keyboard.press("Home");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", "0");
  const next = replay.turnStarts.find((i) => i > 0)!;
  await page.keyboard.press("Shift+ArrowRight");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(next));

  await page.getByRole("button", { name: "Paste a log" }).click();
  const ta = page.getByRole("textbox", { name: "Battle log text" });
  await ta.focus();
  await page.keyboard.type("abc");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(ta).toHaveValue("abc");
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(next));
});

test("global paste", async ({ page }) => {
  await loadSample(page);
  const label = await page.getByTestId("turn-count").allTextContents();
  await globalPaste(page, "hello");
  await page.waitForTimeout(300);
  await expect(page.locator('section[aria-label="TidePool88"]')).toBeVisible();
  await expect(page.locator('section[aria-label="PedroMZFC"]')).toHaveCount(0);
  await expect(page.getByTestId("turn-count")).toHaveText(label);

  await globalPaste(page, REAL);
  await expect(page.locator('section[aria-label="PedroMZFC"]')).toBeVisible();
  await expect(page.locator('section[aria-label="brenfreeze"]')).toBeVisible();
  await expect(page.locator('section[aria-label="TidePool88"]')).toHaveCount(0);
});

test("paste dialog errors", async ({ page }) => {
  await loadSample(page);
  await page.getByRole("button", { name: "Paste a log" }).click();
  const dialog = page.getByRole("dialog", { name: "Paste a battle log" });
  await expect(dialog).toBeVisible();
  const ta = dialog.getByRole("textbox", { name: "Battle log text" });
  await ta.fill("");
  await dialog.getByRole("button", { name: "Replay log" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Paste a battle log first.");
  await ta.fill("just some text");
  await dialog.getByRole("button", { name: "Replay log" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Couldn't find two players");
});

test("home to replay", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Battle log text" }).fill(SAMPLE);
  await page.getByRole("button", { name: "Replay log" }).click();
  // Shown at once on /replay, then stored: the address becomes the replay's own /r/<id>.
  await expect(page).toHaveURL(/\/r\/[0-9A-Za-z]{8}$/);
  await expect(page.getByTestId("rail")).toBeVisible();
});

test("play and pause", async ({ page }) => {
  await loadSample(page);
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption({ index: 3 });
  const before = await value(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const pause = page.getByRole("button", { name: "Pause", exact: true });
  await expect(pause).toBeVisible();
  await expect.poll(() => value(page), { timeout: 3000 }).toBeGreaterThan(before);
  await pause.click();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const stopped = await value(page);
  await page.waitForTimeout(1000);
  expect(await value(page)).toBe(stopped);
});

test("no horizontal scroll", async ({ page }) => {
  await loadSample(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("flip board", async ({ page }) => {
  await loadSample(page);
  const before = await sectionOrder(page, "TidePool88", "Rowan_K");
  expect(before).toHaveLength(2);
  await page.getByRole("button", { name: "Flip board" }).click();
  await expect
    .poll(() => sectionOrder(page, "TidePool88", "Rowan_K"))
    .toEqual([...before].reverse());
});

test("focus states: attack hits the defender, KO leaves a ghost tile", async ({ page }) => {
  await loadSample(page);
  const log = page.getByRole("region", { name: "Battle log" });
  const attack = replay.steps.find((s) => s.action.type === "attack")!;
  const ko = replay.steps.find((s) => s.action.type === "knockOut")!;

  await log.locator(`[data-step="${attack.index}"]`).click();
  await expect(page.getByText(/^−\d+$/)).toBeVisible();

  await log.locator(`[data-step="${ko.index}"]`).click();
  await expect(page.getByTestId("ko-ghost")).toBeVisible();
  await expect(page.getByTestId("ko-ghost")).toContainText("Knocked out");
  // The next step clears the ghost.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("ko-ghost")).toHaveCount(0);
});
