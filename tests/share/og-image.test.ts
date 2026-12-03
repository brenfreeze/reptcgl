import { PNG } from "pngjs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/og", () => ({ ImageResponse: class {} }));
const { pngToJpeg } = await import("@/lib/share/og-image");

describe("pngToJpeg", () => {
  it("re-encodes an opaque PNG as a JPEG of the same size", () => {
    const png = new PNG({ width: 40, height: 21 });
    for (let i = 0; i < png.data.length; i += 4) png.data.set([200, 40, 30, 255], i);
    const jpeg = pngToJpeg(PNG.sync.write(png));
    expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(jpeg.length).toBeGreaterThan(100);
  });
});
