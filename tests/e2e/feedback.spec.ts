import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const REAL = readFileSync(path.join(__dirname, "..", "fixtures", "real-001.txt"), "utf8");

test("home page: send feedback with an optional email", async ({ page }) => {
  let sent: Record<string, string> | null = null;
  await page.route("**/api/feedback", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Feedback" }).click();
  const dialog = page.getByRole("dialog", { name: "Feedback" });
  const send = dialog.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Message" }).fill("Love it");
  await dialog.getByRole("textbox", { name: /Your email/ }).fill("me@example.com");
  await send.click();
  await expect(dialog.getByRole("status")).toHaveText("Thanks! Your feedback was sent.");
  expect(sent).toMatchObject({
    message: "Love it",
    email: "me@example.com",
    page: "/",
    website: "",
  });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("replay page: feedback names the replay, and typing doesn't move the replay", async ({
  page,
}) => {
  let sent: Record<string, string> | null = null;
  await page.route("**/api/feedback", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/replay");
  const paste = page.getByRole("dialog", { name: "Paste a battle log" });
  await paste.getByRole("textbox", { name: "Battle log text" }).fill(REAL);
  await paste.getByRole("button", { name: "Replay log" }).click();
  await expect(page).toHaveURL(/\/r\/[0-9A-Za-z]{8}$/);
  const caption = await page.getByTestId("caption").textContent();

  await page.getByRole("button", { name: "Feedback" }).click();
  const dialog = page.getByRole("dialog", { name: "Feedback" });
  await expect(dialog.getByRole("textbox", { name: "Message" })).toBeFocused();
  await page.keyboard.type("Wrong Pokémon");
  await page.keyboard.press("ArrowLeft");
  await dialog.getByRole("button", { name: "Cancel" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("caption")).toHaveText(caption ?? "");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByRole("status")).toBeVisible();
  expect(sent).toMatchObject({ message: "Wrong Pokémon", page: new URL(page.url()).pathname });
});

// The e2e server has no database and no Resend key: the real API answers 503.
test("says so when feedback can't be sent", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Feedback" }).click();
  const dialog = page.getByRole("dialog", { name: "Feedback" });
  await dialog.getByRole("textbox", { name: "Message" }).fill("Hello");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByRole("alert")).toContainText("isn't available");
  // The message is kept so it can be sent again.
  await expect(dialog.getByRole("textbox", { name: "Message" })).toHaveValue("Hello");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
