import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { isParseError, parseReplay } from "../../src/lib/replay";

const REAL = readFileSync(path.join(__dirname, "..", "fixtures", "real-001.txt"), "utf8");
const parsed = parseReplay(REAL);
if (isParseError(parsed)) throw new Error(parsed.error);
const steps = parsed.steps;
const stepOf = (text: string) => {
  const s = steps.find((x) => x.text === text);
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

test("played Trainer stays on the table through its effect lines", async ({ page }) => {
  await load(page);
  await row(page, stepOf("brenfreeze played Poké Pad.")).click();
  const card = page.getByTestId("played-trainer");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("aria-label", "brenfreeze played Poké Pad");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("played-trainer")).toBeVisible();
  await row(page, stepOf("brenfreeze played Munkidori to the Bench.")).click();
  await expect(page.getByTestId("played-trainer")).toHaveCount(0);
});

test("opponent's Trainer appears on the top side", async ({ page }) => {
  await load(page);
  await row(page, stepOf("PedroMZFC played Hilda.")).click();
  const card = page.getByTestId("played-trainer");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("aria-label", "PedroMZFC played Hilda");
  const [box, rail] = await Promise.all([
    card.boundingBox(),
    page.getByTestId("rail").boundingBox(),
  ]);
  // On the top side: the card's centre is above the band between the two sides.
  expect(box!.y + box!.height / 2).toBeLessThan(rail!.y);
});

test("Ability use shows a badge", async ({ page }) => {
  await load(page);
  await row(page, stepOf("brenfreeze's Meowth ex used Last-Ditch Catch.")).click();
  await expect(
    page.getByTestId("ability-badge").filter({ hasText: "Last-Ditch Catch" }),
  ).toBeVisible();
  await row(page, stepOf("brenfreeze played Munkidori to the Bench.")).click();
  await expect(page.getByTestId("ability-badge")).toHaveCount(0);
});

test("retreat: the Pokémon waits beside the Active Spot until the new Active is named", async ({
  page,
}) => {
  await load(page);
  const me = page.locator('section[aria-label="brenfreeze"]');
  const retreat = stepOf("brenfreeze retreated Drakloak to the Bench.");
  await row(page, retreat).click();
  const waiting = me.getByTestId("retreating");
  await expect(waiting).toBeVisible();
  await expect(waiting).toHaveAttribute("aria-label", "Drakloak is retreating");
  const benchDrakloak = me.locator('[data-testid="pokemon"][data-zone="bench"][title^="Drakloak"]');
  const benchedBefore = await benchDrakloak.count();

  // "- Basic Psychic Energy was discarded from brenfreeze's Drakloak." (retreat cost)
  await page.keyboard.press("ArrowRight");
  await expect(me.getByTestId("retreating")).toBeVisible();

  // "brenfreeze's Budew is now in the Active Spot." completes the retreat.
  await row(page, stepOf("brenfreeze's Budew is now in the Active Spot.")).click();
  await expect(me.getByTestId("retreating")).toHaveCount(0);
  await expect(benchDrakloak).toHaveCount(benchedBefore + 1);
  await expect(me.locator('[data-testid="pokemon"][data-zone="active"]')).toHaveAttribute(
    "title",
    /^Budew/,
  );
});

const after = (from: number, text: string) => {
  const s = steps.find((x) => x.index > from && x.text === text);
  if (!s) throw new Error(`no step after ${from}: ${text}`);
  return s.index;
};
const me = (page: Page) => page.locator('section[aria-label="brenfreeze"]');

test("picked card is placed over the lower half of the played Trainer", async ({ page }) => {
  await load(page);
  await row(page, stepOf("brenfreeze played Poké Pad.")).click();
  await expect(page.getByTestId("selected-cards")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  const picks = page.getByTestId("selected-cards");
  await expect(picks).toBeVisible();
  await expect(picks).toHaveAttribute("aria-label", "1 cards picked");
  const pick = picks.getByTitle("Munkidori");
  await expect(pick).toHaveCount(1);
  const trainer = page.getByTestId("played-trainer");
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([pick.boundingBox(), trainer.boundingBox()]);
      return a && b ? Math.min(a.y - b.y, a.y + a.height - (b.y + b.height)) : 0;
    })
    .toBeGreaterThan(10);
});

test("Ultra Ball shows two discarded cards and the one it drew", async ({ page }) => {
  await load(page);
  const ball = stepOf("brenfreeze played Ultra Ball.");
  await row(page, after(ball, "brenfreeze drew Drakloak.")).click();
  const picks = page.getByTestId("selected-cards");
  await expect(picks).toBeVisible();
  await expect(picks.locator("[data-kind]")).toHaveCount(3);
  await expect(picks.locator('[data-kind="discarded"]')).toHaveCount(2);
});

test("an Ability's picked card sits over the lower half of its Pokémon tile", async ({ page }) => {
  await load(page);
  await row(page, stepOf("brenfreeze's Meowth ex used Last-Ditch Catch.")).click();
  await page.keyboard.press("ArrowRight");
  const pick = page.getByTestId("selected-cards").getByTitle("Judge");
  await expect(pick).toBeVisible();
  const tile = me(page).locator('[data-testid="pokemon"][title^="Meowth ex"]');
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([pick.boundingBox(), tile.boundingBox()]);
      return a && b ? Math.min(a.y - b.y, a.y + a.height - (b.y + b.height)) : 0;
    })
    .toBeGreaterThan(10);
});

test("Ability badge lasts until the turn ends", async ({ page }) => {
  await load(page);
  const recon = stepOf("brenfreeze's Drakloak used Recon Directive.");
  const poffin = after(recon, "brenfreeze played Buddy-Buddy Poffin.");
  await row(page, recon).click();
  await expect(
    page.getByTestId("ability-badge").filter({ hasText: "Recon Directive" }),
  ).toBeVisible();
  await row(page, poffin).click();
  await expect(
    page.getByTestId("ability-badge").filter({ hasText: "Recon Directive" }),
  ).toBeVisible();
  const next = steps.find((x) => x.index > poffin && x.action.type === "turnStart")!;
  await row(page, next.index).click();
  await expect(page.getByTestId("ability-badge")).toHaveCount(0);
});

test("each side shows its own turn count and this turn's once-per-turn actions", async ({
  page,
}) => {
  await load(page);
  // The turn's Energy attachment from the hand (not an Ability/Trainer effect sub-line).
  const attach = steps.find(
    (x) =>
      x.depth === 0 &&
      x.action.type === "attach" &&
      x.action.player === "brenfreeze" &&
      /Energy/.test(x.action.card),
  )!;
  await row(page, attach.index).click();
  const status = me(page).getByTestId("turn-status");
  await expect(status.locator('[data-status="energy"]')).toHaveAttribute("data-done", "true");
  await expect(page.locator('[data-testid="turn-count"][data-player="brenfreeze"]')).toHaveText(
    /^Turn \d+$/,
  );
  const opp = page.locator('section[aria-label="PedroMZFC"]').getByTestId("turn-status");
  await expect(opp.locator("[data-done]")).toHaveCount(0);
});

test("the Stadium sits at the left of the band between the sides", async ({ page }) => {
  await load(page);
  const s = steps.find((x) => x.state.stadium);
  if (!s) throw new Error("no Stadium in real-001");
  await row(page, s.index).click();
  const active = me(page).locator('[data-testid="pokemon"][data-zone="active"]');
  const [stadium, rail, act] = await Promise.all([
    page.getByTestId("stadium").boundingBox(),
    page.getByTestId("rail").boundingBox(),
    active.boundingBox(),
  ]);
  // Left of centre, clear of the Active column, and larger than the band it sits on.
  expect(stadium!.x).toBeGreaterThanOrEqual(rail!.x - 1);
  expect(stadium!.x + stadium!.width).toBeLessThanOrEqual(act!.x);
  expect(stadium!.height).toBeGreaterThan(rail!.height);
});

test("the Supporter chip lights once a Supporter is played (from its card type)", async ({
  page,
}) => {
  await load(page);
  const ld = stepOf("brenfreeze played Lillie's Determination.");
  const chip = me(page).getByTestId("turn-status").locator('[data-status="supporter"]');
  await row(page, ld - 1).click();
  await expect(chip).not.toHaveAttribute("data-done");
  await row(page, ld).click();
  // The Trainer type comes from the card lookup (TCGdex), so allow for the request.
  await expect(chip).toHaveAttribute("data-done", "true", { timeout: 15_000 });
});

test("the Poké Ball sits on the centre line, under both Active Pokémon", async ({ page }) => {
  await load(page);
  await row(page, stepOf("brenfreeze played Poké Pad.")).click();
  const ball = await page.getByTestId("pokeball").boundingBox();
  const actives = page.locator('[data-testid="pokemon"][data-zone="active"]');
  await expect(actives).toHaveCount(2);
  for (const box of [await actives.nth(0).boundingBox(), await actives.nth(1).boundingBox()]) {
    expect(Math.abs(box!.x + box!.width / 2 - (ball!.x + ball!.width / 2))).toBeLessThan(1.5);
  }
});

test("the caption bar under the table shows the turn and the current line", async ({ page }) => {
  await load(page);
  const i = stepOf("brenfreeze played Poké Pad.");
  await row(page, i).click();
  await expect(page.getByTestId("caption")).toHaveText(steps[i]!.text);
  await expect(page.getByTestId("turn-label")).toContainText(`Turn ${steps[i]!.state.turn.number}`);
});

test("the battle log collapses to a strip with the current line, and expands again", async ({
  page,
}) => {
  await load(page);
  const i = stepOf("brenfreeze played Poké Pad.");
  await row(page, i).click();
  const board = await page.getByTestId("rail").boundingBox();
  await page.getByRole("button", { name: "Hide battle log" }).click();
  await expect(page.getByRole("region", { name: "Battle log" })).toHaveCount(0);
  const strip = page.getByRole("button", { name: /^Show battle log/ });
  await expect(strip).toHaveAccessibleName(
    `Show battle log (line ${steps[i]!.lineNo} of ${steps.at(-1)!.lineNo})`,
  );
  // The board takes the room the log gave up.
  const wider = await page.getByTestId("rail").boundingBox();
  expect(wider!.width).toBeGreaterThanOrEqual(board!.width);
  // Remembered across reloads (this browser only). The pasted log is stored and the address is
  // its /r/<id>, so the reload brings the same game straight back.
  await expect(page).toHaveURL(/\/r\/[0-9A-Za-z]{8}$/);
  await page.reload();
  await expect(page.getByTestId("log-mini")).toBeVisible();
  await page.getByRole("button", { name: /^Show battle log/ }).click();
  await expect(page.getByRole("region", { name: "Battle log" })).toBeVisible();
});

test("the winner banner sits over the table and opens the match stats", async ({ page }) => {
  await load(page);
  await page.keyboard.press("End");
  const banner = page.getByTestId("winner");
  await expect(banner).toHaveText("brenfreeze wins");
  const [b, rail] = await Promise.all([
    banner.boundingBox(),
    page.getByTestId("rail").boundingBox(),
  ]);
  expect(Math.abs(b!.y + b!.height / 2 - (rail!.y + rail!.height / 2))).toBeLessThan(40);
  await page.getByRole("button", { name: "Match stats" }).click();
  const sheet = page.getByRole("dialog", { name: "Match stats" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-stat="prizesTaken"] td').nth(1)).toHaveText("6");
  await expect(sheet.locator('[data-testid="stats-row"]')).toHaveCount(13);
});

test("playing into the end of the game opens the match stats by itself", async ({ page }) => {
  await load(page);
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption({ index: 3 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Match stats" })).toBeVisible({ timeout: 10_000 });
});

test("cards drawn by an effect slide in from the deck side", async ({ page }) => {
  await load(page);
  const i = steps.findIndex(
    (s) => s.depth > 0 && s.action.type === "draw" && s.action.player === "brenfreeze",
  );
  await row(page, i).click();
  const pick = page.getByTestId("selected-cards").locator('[data-kind="drew"]').first();
  await expect(pick).toBeVisible();
  expect(await pick.evaluate((e) => getComputedStyle(e).animationName)).toMatch(/drawIn/);
});

test("hands sit between each side's text rows and its field", async ({ page }) => {
  await load(page);
  for (const [name, position] of [
    ["PedroMZFC", "top"],
    ["brenfreeze", "bottom"],
  ] as const) {
    const side = page.locator(`section[aria-label="${name}"]`);
    const hand = await side.getByLabel(new RegExp(`^${name}'s hand`)).boundingBox();
    const turn = await side.getByTestId("turn-count").boundingBox();
    const field = await side.getByRole("group", { name: "Bench" }).boundingBox();
    if (position === "top") {
      expect(hand!.y).toBeGreaterThan(turn!.y); // text, then hand, then the field
      expect(field!.y).toBeGreaterThan(hand!.y);
    } else {
      expect(hand!.y).toBeLessThan(turn!.y); // field, then hand, then text
      expect(hand!.y).toBeGreaterThan(field!.y);
    }
  }
});

test("hovering a Pokémon shows what it evolved from and its attached cards", async ({ page }) => {
  await load(page);
  const s = steps.find((x) => {
    const a = x.state.players.brenfreeze?.active;
    return a && a.evolvedFrom.length > 0 && a.energy.length > 0;
  });
  if (!s) throw new Error("no evolved Active with Energy in real-001");
  await row(page, s.index).click();
  const mon = s.state.players.brenfreeze!.active!;
  await me(page).locator('[data-testid="pokemon"][data-zone="active"]').hover();
  const attached = page.getByTestId("preview-attached");
  await expect(attached).toBeVisible();
  const evolved = attached.locator('[data-group="Evolved from"]');
  for (const name of mon.evolvedFrom) await expect(evolved.getByTitle(name)).toHaveCount(1);
  await expect(attached.locator('[data-group="Energy"]').getByTitle(mon.energy[0]!)).toHaveCount(1);
  // The whole preview stays on screen.
  const panel = page.getByRole("img", { name: /^Preview: / });
  const box = await panel.boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);

  // The pointer can move onto the preview; an attached card then takes the big slot.
  await expect(panel).toHaveAttribute("data-showing", mon.name);
  const first = mon.evolvedFrom[0]!;
  await evolved.getByTitle(first).hover();
  await expect(panel).toHaveAttribute("data-showing", first);
  await attached.locator('[data-group="Energy"]').getByTitle(mon.energy[0]!).hover();
  await expect(panel).toHaveAttribute("data-showing", mon.energy[0]!);
  // Off the strip (still on the preview): back to the Pokémon. Off the preview: closed.
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 20);
  await expect(panel).toHaveAttribute("data-showing", mon.name);
  await page.mouse.move(2, 2);
  await expect(panel).toBeHidden();
});

test("a Stadium in play takes over the table mat", async ({ page }) => {
  await load(page);
  const first = steps.findIndex((x) => x.state.stadium);
  await row(page, first - 1).click();
  await expect(page.getByTestId("stadium-mat")).toHaveCount(0);
  await row(page, first).click();
  const mat = page.getByTestId("stadium-mat");
  await expect(mat).toHaveAttribute("data-stadium", steps[first]!.state.stadium!.name);
  // Under the board's content: the cards stay clickable.
  await me(page).locator('[data-testid="pokemon"]').first().click({ trial: true });
});

test("Itchy Pollen shows on the opponent's side until their turn ends", async ({ page }) => {
  // Budew's printed text, as TCGdex gives it (deterministic: no live lookup needed).
  await page.route("**/api/card-images", async (route) => {
    const res = await route.fetch();
    const json = (await res.json()) as Record<string, unknown>;
    const asked = (route.request().postDataJSON() as { names: string[] }).names;
    if (asked.includes("Budew")) {
      json.Budew = {
        ...((json.Budew as object | null) ?? { id: "x", low: "", high: "", category: "Pokemon" }),
        source: "tcgdex",
        attacks: [
          {
            name: "Itchy Pollen",
            effect:
              "During your opponent's next turn, they can't play any Item cards from their hand.",
          },
        ],
      };
    }
    await route.fulfill({ json });
  });
  await load(page);
  const i = steps.findIndex(
    (x) => x.action.type === "attack" && x.action.attack === "Itchy Pollen",
  );
  const after = parsed.turnStarts.filter((t) => t > i);
  const opp = page.locator('section[aria-label="PedroMZFC"]');
  await row(page, i - 1).click();
  await expect(page.getByTestId("next-turn-effect")).toHaveCount(0);
  await row(page, i).click();
  const chip = opp.getByTestId("next-turn-effect");
  await expect(chip).toContainText("Itchy Pollen", { timeout: 15_000 });
  await expect(chip).toContainText("can't play any Item cards");
  await expect(me(page).getByTestId("next-turn-effect")).toHaveCount(0);
  await row(page, after[0]! + 1).click(); // during their turn
  await expect(chip).toBeVisible();
  await row(page, after[1]!).click(); // my next turn: over
  await expect(page.getByTestId("next-turn-effect")).toHaveCount(0);
});

test("a Stadium slides in from its player's side, and a replaced one fades out", async ({
  page,
}) => {
  await load(page);
  const first = steps.findIndex((x) => x.state.stadium);
  const s = steps[first]!.state.stadium!;
  await row(page, first).click();
  const card = page.getByTestId("stadium");
  // The log owner sits at the bottom.
  await expect(card).toHaveAttribute("data-from", s.owner === "brenfreeze" ? "bottom" : "top");
  expect(await card.evaluate((e) => getComputedStyle(e).animationName)).toMatch(/stadiumIn/);
  // Gone from play (step back before it): the old card fades out, then is removed.
  await row(page, first - 1).click();
  await expect(card).toHaveCount(0);
  const out = page.getByTestId("stadium-leaving");
  await expect(out).toHaveCount(1);
  expect(await out.evaluate((e) => getComputedStyle(e).animationName)).toMatch(/stadiumOut/);
  await expect(out).toHaveCount(0);
});

test("a Bench Pokémon tilted for its Ability isn't clipped by the Bench", async ({ page }) => {
  await load(page);
  const i = steps.findIndex(
    (x) =>
      x.action.type === "ability" &&
      x.action.player === "brenfreeze" &&
      !x.state.players.brenfreeze?.active?.name.startsWith(x.action.pokemon),
  );
  if (i < 0) throw new Error("no Bench Ability in real-001");
  await row(page, i).click();
  const tile = me(page).locator('[data-testid="pokemon"][data-zone="bench"]', {
    has: page.getByTestId("ability-badge"),
  });
  const bench = me(page).getByRole("group", { name: "Bench" });
  await expect(tile).toHaveCount(1);
  // The tilted tile's corners (and its outline) stay inside the Bench's scroll box.
  const { clip, rect } = await tile.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const b = el.closest('[role="group"]')!.getBoundingClientRect();
    return { rect: { t: r.top - 4, b: r.bottom + 4 }, clip: { t: b.top, b: b.bottom } };
  });
  expect(rect.t).toBeGreaterThanOrEqual(clip.t);
  expect(rect.b).toBeLessThanOrEqual(clip.b);
  await expect(bench).toBeVisible();
});

test("attached Basic Energy shows its type's orb from the sprite", async ({ page }) => {
  await load(page);
  const s = steps.findIndex((x) =>
    x.state.players.brenfreeze?.active?.energy.some((e) => /^Basic /.test(e)),
  );
  await row(page, s).click();
  const icon = me(page)
    .locator('[data-testid="pokemon"][data-zone="active"]')
    .getByRole("img", { name: /^Basic .* Energy$/ })
    .first();
  const name = (await icon.getAttribute("aria-label"))!;
  const type = /Basic (\w+) Energy/.exec(name)![1]!.toLowerCase();
  await expect(icon).toHaveAttribute("data-type", type);
  expect(await icon.evaluate((e) => getComputedStyle(e).backgroundImage)).toMatch(
    /energy-sprite\.webp/,
  );
  // The sprite is served by the app.
  expect((await page.request.get("/energy-sprite.webp")).ok()).toBe(true);
});

test("the match stats show each player's best performing card", async ({ page }) => {
  await load(page);
  await page.keyboard.press("End");
  await page.getByRole("button", { name: "Match stats" }).click();
  const best = page.getByTestId("best-card");
  await expect(best).toHaveCount(2);
  await expect(best.filter({ hasText: "PedroMZFC" })).toContainText("Mega Lucario ex");
  await expect(best.filter({ hasText: "brenfreeze" })).toContainText("Dragapult ex");
  await expect(best.filter({ hasText: "brenfreeze" })).toContainText("6 Prize cards");
});

test("dragging the seekbar doesn't select its turn labels", async ({ page }) => {
  await load(page);
  const strip = page.getByRole("slider", { name: "Replay position" });
  expect(await strip.evaluate((e) => getComputedStyle(e).userSelect)).toBe("none");
  const box = (await strip.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => String(window.getSelection()))).toBe("");
});

test("the table glows on the side whose turn it is", async ({ page }) => {
  await load(page);
  const glow = (side: string) => page.locator(`[data-testid="turn-glow"][data-side="${side}"]`);
  // Setup: nobody's turn.
  await row(page, 0).click();
  await expect(glow("top")).toHaveAttribute("data-on", "false");
  await expect(glow("bottom")).toHaveAttribute("data-on", "false");
  // The log owner (brenfreeze) sits at the bottom.
  const mine = steps.findIndex((x) => x.state.turn.player === "brenfreeze");
  await row(page, mine).click();
  await expect(glow("bottom")).toHaveAttribute("data-on", "true");
  await expect(glow("top")).toHaveAttribute("data-on", "false");
  const theirs = steps.findIndex((x) => x.state.turn.player === "PedroMZFC");
  await row(page, theirs).click();
  await expect(glow("top")).toHaveAttribute("data-on", "true");
  await expect(glow("bottom")).toHaveAttribute("data-on", "false");
});

test("a turn start swooshes toward the player whose turn begins", async ({ page }) => {
  await load(page);
  const start = (who: string) =>
    steps.findIndex((x) => x.action.type === "turnStart" && x.action.player === who);
  await row(page, start("PedroMZFC")).click();
  const swoosh = page.getByTestId("turn-swoosh");
  await expect(swoosh).toHaveAttribute("data-to", "top");
  expect(await swoosh.locator("div").evaluate((e) => getComputedStyle(e).animationName)).toMatch(
    /swooshUp/,
  );
  await row(page, start("brenfreeze")).click();
  await expect(swoosh).toHaveAttribute("data-to", "bottom");
  // Only on the turn-start step itself.
  await page.keyboard.press("ArrowRight");
  await expect(swoosh).toHaveCount(0);
});
