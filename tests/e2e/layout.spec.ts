import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// The rail must be a constant height and never push the bottom side, whatever the step shows
// (details, long captions, stadium, winner, coin flip).

async function measure(page: Page) {
  return page.evaluate(() => {
    const r = document.querySelector<HTMLElement>('[data-testid="rail"]')!.getBoundingClientRect();
    const secs = [...document.querySelectorAll<HTMLElement>("section[aria-label]")].map((e) =>
      e.getBoundingClientRect(),
    );
    const last = secs[secs.length - 1]!;
    return {
      railH: Math.round(r.height * 10) / 10,
      railY: Math.round(r.top * 10) / 10,
      bottomY: Math.round(last.top * 10) / 10,
      sections: secs.length,
      pos: document.querySelector('[data-testid="position"]')?.textContent ?? "",
    };
  });
}

async function walk(page: Page) {
  await page.getByTestId("rail").waitFor();
  await page.keyboard.press("Home");
  const first = await measure(page);
  expect(first.sections).toBe(2);
  let steps = 0;
  for (let i = 0; i < 2000; i++) {
    const before = (await measure(page)).pos;
    await page.keyboard.press("ArrowRight");
    const m = await measure(page);
    if (m.pos === before) break;
    steps++;
    expect(m.railH, `rail height at ${m.pos}`).toBe(first.railH);
    expect(m.railY, `rail y at ${m.pos}`).toBe(first.railY);
    expect(m.bottomY, `bottom side y at ${m.pos}`).toBe(first.bottomY);
  }
  expect(steps).toBeGreaterThan(10);
}

test("sample: rail height and bottom side never move", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/replay");
  await page.getByRole("button", { name: "Load sample" }).click();
  await walk(page);
});

test("real log: rail height and bottom side never move", async ({ page }) => {
  test.setTimeout(240_000);
  const text = readFileSync("tests/fixtures/real-001.txt", "utf8");
  await page.goto("/replay");
  await page.getByRole("textbox", { name: "Battle log text" }).fill(text);
  await page.getByRole("button", { name: "Replay log" }).click();
  await walk(page);
});
