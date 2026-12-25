import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_IMAGE_DIMENSION,
  imageTargetDimensions,
  normalizeImageForUpload,
} from "./image-normalize";

describe("image normalization limits", () => {
  it("scales the longest side to 2048 px while keeping the aspect ratio", () => {
    expect(imageTargetDimensions(4096, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(imageTargetDimensions(1000, 4000)).toEqual({ width: 512, height: 2048 });
    expect(imageTargetDimensions(800, 600)).toEqual({ width: 800, height: 600 });
    expect(MAX_UPLOAD_IMAGE_DIMENSION).toBe(2048);
  });

  it("leaves an animated GIF byte-identical", async () => {
    const gif = new File(["GIF89a-animated"], "anim.gif", { type: "image/gif" });
    await expect(normalizeImageForUpload(gif)).resolves.toBe(gif);
  });

  it("leaves non-image and unsupported documents unchanged", async () => {
    const text = new File(["hello"], "note.txt", { type: "text/plain" });
    await expect(normalizeImageForUpload(text)).resolves.toBe(text);
  });
});
