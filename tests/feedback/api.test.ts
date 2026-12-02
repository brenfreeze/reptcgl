import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn<(q: string, params: unknown[]) => Promise<unknown[]>>();
vi.mock("@/lib/db", () => ({
  db: () => (process.env.DATABASE_URL ? { query } : null),
}));
vi.mock("@vercel/functions", () => ({ metric: vi.fn() }));

const { POST } = await import("@/app/api/feedback/route");
const { allowFeedback, bodyFor, resetFeedbackLimit, subjectFor } =
  await import("@/lib/feedback/server");

const fetchMock = vi.fn<typeof fetch>();
let ip = 0;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://x/api/feedback", {
      method: "POST",
      headers: { "x-forwarded-for": `10.0.0.${++ip}`, "user-agent": "test-agent", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://test");
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("FEEDBACK_TO", "owner@example.com");
  vi.stubEnv("FEEDBACK_FROM", "");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockResolvedValue(Response.json({ id: "email-1" }));
  query.mockReset().mockResolvedValue([]);
  resetFeedbackLimit();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/feedback", () => {
  it("emails the owner through Resend and stores the message", async () => {
    const res = await post({
      message: "The coin flip\nis upside down",
      email: "a@b.co",
      page: "/r/abc",
    });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    const sent = JSON.parse(String(init?.body));
    expect(sent).toMatchObject({
      from: "reptcgl <onboarding@resend.dev>",
      to: ["owner@example.com"],
      subject: "reptcgl feedback: The coin flip",
      reply_to: "a@b.co",
    });
    expect(sent.text).toContain("is upside down");
    expect(sent.text).toContain("Page: /r/abc");
    expect(sent.text).toContain("Browser: test-agent");
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]![1]).toEqual([
      "The coin flip\nis upside down",
      "a@b.co",
      "/r/abc",
      "test-agent",
      true,
    ]);
  });

  it("leaves reply_to out without an email", async () => {
    await post({ message: "hi", email: "" });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(sent).not.toHaveProperty("reply_to");
  });

  it("still succeeds when only one destination works, and records whether it was emailed", async () => {
    fetchMock.mockResolvedValue(new Response("bad key", { status: 401 }));
    expect((await post({ message: "stored only" })).status).toBe(200);
    expect(query.mock.calls[0]![1]!.at(-1)).toBe(false);

    fetchMock.mockResolvedValue(Response.json({ id: "x" }));
    query.mockRejectedValue(new Error("db down"));
    expect((await post({ message: "emailed only" })).status).toBe(200);
  });

  it("emails without a database, stores without email", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect((await post({ message: "a" })).status).toBe(200);
    expect(query).not.toHaveBeenCalled();

    vi.stubEnv("DATABASE_URL", "postgres://test");
    vi.stubEnv("RESEND_API_KEY", "");
    fetchMock.mockClear();
    expect((await post({ message: "b" })).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
  });

  it("502 when every destination fails", async () => {
    fetchMock.mockRejectedValue(new Error("network"));
    query.mockRejectedValue(new Error("db down"));
    expect((await post({ message: "lost" })).status).toBe(502);
  });

  it("503 with nowhere to send it", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await post({ message: "x" })).status).toBe(503);
  });

  it("400 for an empty, oversized or malformed body", async () => {
    expect((await post({ message: "   " })).status).toBe(400);
    expect((await post({ message: "x".repeat(4001) })).status).toBe(400);
    expect((await post({ message: "x", email: "not an email" })).status).toBe(400);
    expect((await post("{nope")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("quietly drops messages that fill the honeypot", async () => {
    const res = await post({ message: "buy now", website: "http://spam" });
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it("429 after five messages from one address", async () => {
    const same = { "x-forwarded-for": "203.0.113.9, 10.1.1.1" };
    for (let i = 0; i < 5; i++) expect((await post({ message: `m${i}` }, same)).status).toBe(200);
    expect((await post({ message: "m5" }, same)).status).toBe(429);
    expect((await post({ message: "other" })).status).toBe(200);
  });
});

describe("feedback helpers", () => {
  it("lets an address send again after the window", () => {
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(allowFeedback("ip", t)).toBe(true);
    expect(allowFeedback("ip", t + 1000)).toBe(false);
    expect(allowFeedback("ip", t + 10 * 60_000)).toBe(true);
  });

  it("builds the subject from the first line, cut to fit", () => {
    expect(subjectFor("  Short one  \nmore")).toBe("reptcgl feedback: Short one");
    expect(subjectFor("x".repeat(100))).toBe(`reptcgl feedback: ${"x".repeat(59)}…`);
  });

  it("notes what wasn't given", () => {
    expect(bodyFor({ message: "hi", email: null, page: null, userAgent: null })).toContain(
      "Reply to: (not given)",
    );
  });
});
