import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  MAX_REMOTE_IMAGE_BYTES,
  fetchRemoteImage,
  loadImage,
  readLocalImage,
  resolveImageMime,
  sniffImageMime,
  type HopResponse,
  type RemoteImageTransport,
} from "../../../../plugins/modlens/src/image-input";
import { ModlensImageError } from "../../../../plugins/modlens/src/errors";
import {
  removeDir,
  tempDir,
} from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("payload"),
]);
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from("payload"),
]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.from("payload")]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP"),
  Buffer.from("payload"),
]);
const HEIC = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from("ftypheic"),
  Buffer.from("payload"),
]);
const HEIF = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from("ftypmif1"),
  Buffer.from("payload"),
]);

const CASES: Array<[string, Buffer]> = [
  ["image/png", PNG],
  ["image/jpeg", JPEG],
  ["image/gif", GIF],
  ["image/webp", WEBP],
  ["image/heic", HEIC],
  ["image/heif", HEIF],
];

describe("modlens image sniffing", () => {
  it("recognises every supported magic-byte header", () => {
    for (const [mime, buffer] of CASES) {
      expect(sniffImageMime(buffer)).toBe(mime);
      expect(resolveImageMime(buffer, "image.bin")).toBe(mime);
    }
  });

  it("rejects content that is not an image regardless of extension or content type", () => {
    expect(sniffImageMime(Buffer.from("just text"))).toBeNull();
    expect(sniffImageMime(Buffer.alloc(0))).toBeNull();
    expect(sniffImageMime(PNG.subarray(0, 4))).toBeNull();
    expect(() => resolveImageMime(Buffer.from("plain text"), "photo.png")).toThrow(
      ModlensImageError
    );
  });

  it("reports a clear resolveImageMime error shape", () => {
    let error: unknown;
    try {
      resolveImageMime(Buffer.from("plain text"), "https://example.com/photo.png?token=1");
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ModlensImageError);
    const message = (error as Error).message;
    expect(message).toContain("does not look like a supported image");
    expect(message).toContain("https://example.com/photo.png");
    expect(message).not.toContain("token=1");
  });
});

describe("modlens local image loading", () => {
  let root = "";

  beforeEach(async () => {
    root = await tempDir("harness-modlens-image-");
  });

  afterEach(async () => {
    await removeDir(root);
  });

  it("loads a real local image and sniffs its MIME type", async () => {
    const path = join(root, "shot.png");
    await writeFile(path, PNG);

    const loaded = await readLocalImage(path);
    expect(loaded.mimeType).toBe("image/png");
    expect(loaded.bytes.equals(PNG)).toBe(true);
  });

  it("rejects a non-image local file even when its extension lies", async () => {
    const path = join(root, "fake.png");
    await writeFile(path, "this is not an image");

    await expect(readLocalImage(path)).rejects.toBeInstanceOf(ModlensImageError);
    await expect(readLocalImage(path)).rejects.toThrow(
      "does not look like a supported image"
    );
  });

  it("enforces the local size cap from stat and from the read bytes", async () => {
    const path = join(root, "large.png");
    await writeFile(path, PNG);

    await expect(readLocalImage(path, 4)).rejects.toThrow(
      `over the 4-byte limit`
    );
    await expect(readLocalImage(path, MAX_REMOTE_IMAGE_BYTES)).resolves.toBeDefined();
  });

  it("rejects missing paths and directories", async () => {
    await expect(
      readLocalImage(join(root, "missing.png"))
    ).rejects.toThrow("Input image not found");

    const directory = join(root, "folder");
    await mkdir(directory);
    await expect(readLocalImage(directory)).rejects.toThrow(
      "Input is not a file"
    );
  });

  it("loads local paths and file URLs through loadImage, and rejects empty input", async () => {
    const path = join(root, "shot.gif");
    await writeFile(path, GIF);

    const local = await loadImage(path);
    expect(local.kind).toBe("local");
    expect(local.mimeType).toBe("image/gif");

    const fileUrl = await loadImage(`file://${path}`);
    expect(fileUrl.source).toBe(path);
    expect(fileUrl.mimeType).toBe("image/gif");

    await expect(loadImage("   ")).rejects.toThrow(
      "An image path or URL is required"
    );
  });

  it("refuses remote sources when remote images are disabled", async () => {
    await expect(
      loadImage("https://93.184.216.34/image.png", { allowRemoteImages: false })
    ).rejects.toThrow("Remote image URLs are disabled");
  });
});

describe("modlens remote image transport seam", () => {
  function recordingTransport(
    responses: HopResponse[]
  ): { transport: RemoteImageTransport; calls: Array<URL> } {
    const calls: Array<URL> = [];
    const transport: RemoteImageTransport = async (url) => {
      calls.push(url);
      const next = responses.shift();
      if (!next) throw new Error("unexpected extra transport call");
      return next;
    };
    return { transport, calls };
  }

  it("returns image bytes and sniffs the mime type on a successful hop", async () => {
    const { transport, calls } = recordingTransport([
      { status: 200, bytes: PNG, contentType: "text/plain" },
    ]);

    const result = await fetchRemoteImage(
      "https://93.184.216.34/image.png",
      1000,
      1024,
      transport
    );

    expect(result.mimeType).toBe("image/png");
    expect(result.bytes.equals(PNG)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].hostname).toBe("93.184.216.34");
  });

  it("re-validates a redirect target and rejects a private hop before the second transport call", async () => {
    const { transport, calls } = recordingTransport([
      {
        status: 302,
        bytes: Buffer.alloc(0),
        location: "http://127.0.0.1/secret.png",
      },
    ]);

    await expect(
      fetchRemoteImage("https://93.184.216.34/image.png", 1000, 1024, transport)
    ).rejects.toThrow("Blocked private or reserved image target");

    expect(calls).toHaveLength(1);
    expect(calls[0].hostname).toBe("93.184.216.34");
  });

  it("rejects oversized transport bytes", async () => {
    const oversized = Buffer.concat([PNG, Buffer.alloc(64)]);
    const { transport } = recordingTransport([
      { status: 200, bytes: oversized, contentType: "image/png" },
    ]);

    await expect(
      fetchRemoteImage("https://93.184.216.34/image.png", 1000, 16, transport)
    ).rejects.toThrow("exceeds the 16-byte limit");
  });

  it("rejects non-image remote bytes", async () => {
    const { transport } = recordingTransport([
      { status: 200, bytes: Buffer.from("hello, not an image") },
    ]);

    await expect(
      fetchRemoteImage("https://93.184.216.34/image.png", 1000, 1024, transport)
    ).rejects.toThrow("does not look like a supported image");
  });

  it("rejects a redirect without a location header", async () => {
    const { transport } = recordingTransport([{ status: 301, bytes: Buffer.alloc(0) }]);

    await expect(
      fetchRemoteImage("https://93.184.216.34/image.png", 1000, 1024, transport)
    ).rejects.toThrow("missing location header");
  });

  it("stops after the redirect budget is exhausted", async () => {
    const responses: HopResponse[] = [];
    for (let index = 0; index < 8; index += 1) {
      responses.push({
        status: 302,
        bytes: Buffer.alloc(0),
        location: "https://93.184.216.34/next.png",
      });
    }
    const { transport, calls } = recordingTransport(responses);

    await expect(
      fetchRemoteImage("https://93.184.216.34/image.png", 1000, 1024, transport)
    ).rejects.toThrow("Too many redirects");

    expect(calls.length).toBeLessThanOrEqual(6);
  });
});

describe("modlens requestImageHop against a loopback HTTP server", () => {
  let server: import("node:http").Server;
  let base: URL;

  beforeAll(async () => {
    const { createServer } = await import("node:http");
    server = createServer((req, res) => {
      req.on("error", () => void 0);
      res.on("error", () => void 0);
      const route = req.url ?? "/";
      if (route === "/ok") {
        res.writeHead(200, {
          "content-type": "image/png",
          "content-length": String(PNG.length),
        });
        res.end(PNG);
        return;
      }
      if (route === "/big-header") {
        res.writeHead(200, { "content-length": "1000" });
        res.end("x");
        return;
      }
      if (route === "/big-stream") {
        res.writeHead(200);
        res.write(Buffer.alloc(64, 1));
        setTimeout(() => res.end(Buffer.alloc(64, 1)), 5);
        return;
      }
      if (route === "/redirect") {
        res.writeHead(302, { location: "/ok" });
        res.end();
        return;
      }
      if (route === "/slow") {
        return;
      }
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("nope");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as import("node:net").AddressInfo;
    base = new URL(`http://127.0.0.1:${address.port}/`);
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function pinned(): { hostname: string; address: string; family: number } {
    return { hostname: "127.0.0.1", address: "127.0.0.1", family: 4 };
  }

  it("returns the status, bytes and content type of a real response", async () => {
    const { requestImageHop } = await import(
      "../../../../plugins/modlens/src/image-input"
    );
    const response = await requestImageHop(
      new URL("ok", base),
      pinned(),
      5000,
      1024
    );

    expect(response.status).toBe(200);
    expect(response.contentType).toBe("image/png");
    expect(response.bytes.equals(PNG)).toBe(true);
  });

  it("surfaces a redirect status and location without following it", async () => {
    const { requestImageHop } = await import(
      "../../../../plugins/modlens/src/image-input"
    );
    const response = await requestImageHop(
      new URL("redirect", base),
      pinned(),
      5000,
      1024
    );

    expect(response.status).toBe(302);
    expect(response.location).toBe("/ok");
    expect(response.bytes.length).toBe(0);
  });

  it("rejects from the declared content-length before reading the body", async () => {
    const { requestImageHop } = await import(
      "../../../../plugins/modlens/src/image-input"
    );

    await expect(
      requestImageHop(new URL("big-header", base), pinned(), 5000, 16)
    ).rejects.toThrow("over the 16-byte limit");
  });

  it("rejects a streamed body that grows past the cap", async () => {
    const { requestImageHop } = await import(
      "../../../../plugins/modlens/src/image-input"
    );

    await expect(
      requestImageHop(new URL("big-stream", base), pinned(), 5000, 16)
    ).rejects.toThrow("exceeds the 16-byte limit");
  });

  it("rejects a non-2xx response and a timing-out response", async () => {
    const { requestImageHop } = await import(
      "../../../../plugins/modlens/src/image-input"
    );

    await expect(
      requestImageHop(new URL("missing", base), pinned(), 5000, 1024)
    ).rejects.toThrow("Failed to download image (404)");

    await expect(
      requestImageHop(new URL("slow", base), pinned(), 100, 1024)
    ).rejects.toThrow("timed out after 100 ms");
  });
});
