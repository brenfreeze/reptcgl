// Browser side of short links: store a log on the server and get its id.
import { encodeLog } from "./link";

const ID = /^[0-9A-Za-z]{8}$/;

/** The stored copy's id for this log, or null when the server can't store it (offline, no DB). */
export async function createShareId(text: string): Promise<string | null> {
  try {
    const res = await fetch("/api/share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload: await encodeLog(text) }),
    });
    if (!res.ok) return null;
    const { id } = (await res.json()) as { id?: unknown };
    return typeof id === "string" && ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
