import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeLog, encodeLog, MAX_LOG_BYTES, payloadFromHash, shareUrl } from "@/lib/share/link";

const fixture = (f: string) => readFileSync(join(__dirname, "../fixtures", f), "utf8");
const FIXTURES = ["sample-battle.txt", "real-001.txt", "real-002.txt", "real-003.txt"];

describe("share links (the log in the URL fragment)", () => {
  it.each(FIXTURES)("%s round-trips exactly", async (f) => {
    const text = fixture(f);
    const payload = await encodeLog(text);
    expect(payload).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(await decodeLog(payload)).toBe(text);
  });

  it("a real game fits in about 2.5K characters", async () => {
    for (const f of FIXTURES.slice(1)) {
      const url = await shareUrl("https://example.app", fixture(f));
      expect(url.length, f).toBeLessThan(3000);
    }
  });

  it("keeps non-ASCII text (é, curly apostrophes)", async () => {
    const text = "Alice’s Poké Pad — “quoted” ✓";
    expect(await decodeLog(await encodeLog(text))).toBe(text);
  });

  it("reads the payload from a location hash", async () => {
    const url = await shareUrl("https://example.app", "Alice drew a card.");
    const hash = url.slice(url.indexOf("#"));
    expect(await decodeLog(payloadFromHash(hash)!)).toBe("Alice drew a card.");
    expect(payloadFromHash("#other=1")).toBeNull();
    expect(payloadFromHash("")).toBeNull();
  });

  it("returns null for anything that isn't a payload, never throws", async () => {
    for (const bad of ["", "v1.", "v2.abc", "v1.!!!", "v1.AAAA", "hello", "v1.____"]) {
      expect(await decodeLog(bad), bad).toBeNull();
    }
  });

  it("refuses payloads that inflate past the size cap", async () => {
    const bomb = await encodeLog("a".repeat(MAX_LOG_BYTES + 1));
    expect(bomb.length).toBeLessThan(2000); // tiny link, huge text
    expect(await decodeLog(bomb)).toBeNull();
  });
});
