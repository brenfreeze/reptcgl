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

const SHORT = /\/r\/[0-9A-Za-z]{8}$/;

// The e2e server keeps shares in memory (SHARE_STORE=memory), so this is the real flow minus Neon.
test("pasting a log stores it and moves to its own /r/<id> address", async ({ page, browser }) => {
  await load(page);
  await expect(page).toHaveURL(SHORT);
  const url = page.url();
  // Share copies that same address.
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page.getByTestId("share-url")).toHaveValue(url); // headless: clipboard blocked

  // Anyone with the link gets the game: a fresh browser, nothing in memory or storage.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(url);
  await expect(other.getByRole("dialog", { name: "Paste a battle log" })).toHaveCount(0);
  await expect(other.getByRole("region", { name: "Battle log" })).toBeVisible();
  await other.keyboard.press("End");
  await expect(other.getByTestId("winner")).toHaveText("brenfreeze wins");
  await ctx.close();
});

test("the same log always gets the same address", async ({ page }) => {
  await load(page);
  await expect(page).toHaveURL(SHORT);
  const first = page.url();
  await load(page);
  await expect(page).toHaveURL(first);
});

test("save keeps the link in this browser and the home page opens it", async ({ page }) => {
  await load(page);
  await expect(page).toHaveURL(SHORT);
  const url = page.url();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const stored = await page.evaluate(() => localStorage.getItem("reptcgl:saved") ?? "");
  expect(stored).not.toContain("drew"); // a link and a label, not the log

  await page.goto("/");
  const list = page.getByTestId("saved-list");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("PedroMZFC vs brenfreeze");
  await expect(list).toContainText("brenfreeze won");
  await list.getByRole("link", { name: /PedroMZFC vs brenfreeze/ }).click();
  await expect(page).toHaveURL(url);
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

  // Unsave from the header, then it's gone from home.
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("saved-list")).toHaveCount(0);
});

test("the sample isn't stored until it's shared", async ({ page }) => {
  await page.goto("/replay");
  await page
    .getByRole("dialog", { name: "Paste a battle log" })
    .getByRole("button", { name: "Load sample" })
    .click();
  await expect(page.getByRole("region", { name: "Battle log" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/replay$/);
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page.getByTestId("share-url")).toHaveValue(SHORT);
  await expect(page).toHaveURL(SHORT);
});

test("when the server can't store it: a local replay, a long link, and Save says so", async ({
  page,
  browser,
}) => {
  await page.route("**/api/share", (route) => route.fulfill({ status: 503, body: "{}" }));
  await load(page);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/replay$/);

  await page.getByRole("button", { name: "Share link" }).click();
  const url = await page.getByTestId("share-url").inputValue();
  expect(url).toMatch(/\/replay#log=v1\.[A-Za-z0-9_-]+$/);
  expect(url.length).toBeLessThan(3000);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Couldn't reach the server" }),
  ).toBeVisible();

  // The long link still opens the game anywhere.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(url);
  await expect(other.getByRole("region", { name: "Battle log" })).toBeVisible();
  await other.keyboard.press("End");
  await expect(other.getByTestId("winner")).toHaveText("brenfreeze wins");
  await ctx.close();
});

test("with clipboard access the link is copied", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  await load(page);
  await expect(page).toHaveURL(SHORT);
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(page.url());
  expect(copied.startsWith(`${baseURL}/r/`)).toBe(true);
  await ctx.close();
});

test("loading another log moves the address bar to that game", async ({ page }) => {
  await page.route("**/api/share", (route) => route.fulfill({ status: 503, body: "{}" }));
  await load(page);
  await page.getByRole("button", { name: "Share link" }).click();
  const url = await page.getByTestId("share-url").inputValue();
  await page.unroute("**/api/share");
  await page.goto(url);
  await expect(page.getByRole("region", { name: "Battle log" })).toBeVisible();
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

test("an unknown short link says so in the paste dialog", async ({ page }) => {
  for (const id of ["abcdEFGH", "nope"]) {
    await page.goto(`/r/${id}`);
    const dialog = page.getByRole("dialog", { name: "Paste a battle log" });
    await expect(dialog.getByRole("alert")).toContainText("doesn't exist");
  }
});

test("a stored replay has link-preview tags and a small, cacheable JPEG", async ({ page }) => {
  await load(page);
  await expect(page).toHaveURL(SHORT);
  const url = page.url();
  // In <head> for every fetcher, not only known bots (Messenger and opengraph.xyz read <head>).
  for (const ua of ["Twitterbot/1.0", "Mozilla/5.0 (Macintosh) Chrome/140 Safari/537.36"]) {
    const html = await (await page.request.get(url, { headers: { "user-agent": ua } })).text();
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain('<meta property="og:title" content="PedroMZFC vs brenfreeze"');
    expect(head).toMatch(
      /<meta property="og:description" content="brenfreeze wins in \d+ turns\. Best cards: Mega Lucario ex \(PedroMZFC\) and Dragapult ex \(brenfreeze\)\./,
    );
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image"');
    expect(head).toContain('<meta property="og:image:type" content="image/jpeg"');
  }
  const html = await (await page.request.get(url)).text();
  const image = /<meta property="og:image" content="[^"]*?(\/r\/\w+\/og\.jpg)"/.exec(html)?.[1];
  expect(image).toBeTruthy();
  const res = await page.request.get(image!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/jpeg");
  expect(res.headers()["cache-control"]).toContain("s-maxage=");
  const body = await res.body();
  expect(body.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff])); // a JPEG
  expect(body.length).toBeLessThan(400_000); // Messenger drops large previews
});

test("the home page has a site link preview", async ({ page }) => {
  const html = await (await page.request.get("/")).text();
  const head = html.slice(0, html.indexOf("</head>"));
  expect(head).toContain('<meta property="og:site_name" content="reptcgl"');
  expect(head).toMatch(/<meta property="og:image" content="[^"]*\/og\.jpg"/);
  const res = await page.request.get("/og.jpg");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/jpeg");
});
