// Share links with no database: the whole battle log travels in the URL fragment.
//
//   /replay#log=v1.<base64url(deflate-raw(utf-8 log))>
//
// The fragment is never sent to the server (not in requests, server logs or Referer), so the log
// still only leaves the browser when the person shares the link. Compression is the browser's own
// CompressionStream (no dependency). A real game is ~12-14 KB of text and ~2.4-2.8 K characters
// once encoded. "Encrypting" it would add nothing: the key would have to travel in the same link.
//
// Pure apart from the Web Streams API (available in browsers and Node 18+).

export const SHARE_PARAM = "log";
const VERSION = "v1.";
/** Inflated logs larger than this are refused (a link can't make us allocate without bound). */
export const MAX_LOG_BYTES = 512 * 1024;

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  max = Infinity,
) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await out.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await out.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return all;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** The fragment payload for a log: `v1.<data>`. */
export async function encodeLog(text: string): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(text), new CompressionStream("deflate-raw"));
  return VERSION + toBase64Url(packed);
}

/** The log in a payload made by `encodeLog`, or null if it isn't one (never throws). */
export async function decodeLog(payload: string): Promise<string | null> {
  if (!payload.startsWith(VERSION)) return null;
  const bytes = fromBase64Url(payload.slice(VERSION.length));
  if (!bytes || bytes.length === 0) return null;
  try {
    const raw = await pipe(bytes, new DecompressionStream("deflate-raw"), MAX_LOG_BYTES);
    return new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch {
    return null;
  }
}

/** The payload in a location hash ("#log=v1.…"), or null. */
export function payloadFromHash(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  return params.get(SHARE_PARAM);
}

/** A full share URL for `origin` (e.g. "https://reptcgl.app"). */
export async function shareUrl(origin: string, text: string): Promise<string> {
  return `${origin}/replay#${SHARE_PARAM}=${await encodeLog(text)}`;
}
