import { describe, expect, it } from "vitest";
import {
  resolveRequestAttachments,
  type ResolveAttachmentOptions,
} from "../../../../src/backend/core/attachment/request";
import type { AttachmentContent } from "../../../../src/backend/core/attachment/types";
import type { LlmMessage } from "../../../../src/shared/session/models";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function contentOf(id: string, filename: string, contentType: string, data: Buffer): AttachmentContent {
  return {
    attachment: {
      id,
      filename,
      contentType,
      size: data.length,
      sha256: "abcdef0123456789",
      createdAt: 0,
      url: `/attachments/${id}/content`,
    },
    data,
  };
}

const stored: Record<string, AttachmentContent> = {
  img: contentOf("img", "pixel.png", "image/png", Buffer.from(PNG_BASE64, "base64")),
  note: contentOf("note", "note.txt", "text/plain", Buffer.from("hello note", "utf8")),
  pdf: contentOf("pdf", "paper.pdf", "application/pdf", Buffer.from("%PDF-1.4", "utf8")),
};

function read(id: string): Promise<AttachmentContent> {
  const content = stored[id];
  return content ? Promise.resolve(content) : Promise.reject(new Error("missing"));
}

function userMessage(content: LlmMessage["content"]): LlmMessage {
  return { id: "u1", role: "user", content };
}

describe("resolveRequestAttachments", () => {
  const options: ResolveAttachmentOptions = { read };

  it("turns an image reference into a data URL block", async () => {
    const [resolved] = await resolveRequestAttachments(
      [
        userMessage([
          { type: "text", text: "look" },
          { type: "image", attachment: { id: "img", filename: "pixel.png", contentType: "image/png", size: 70, sha256: "abc" } },
        ]),
      ],
      options
    );
    expect(resolved.content).toEqual([
      { type: "text", text: "look" },
      { type: "image_url", image_url: { url: `data:image/png;base64,${PNG_BASE64}` } },
    ]);
  });

  it("inlines a small text file and gives a PDF a read-only path handle", async () => {
    const readPaths: string[] = [];
    const [resolved] = await resolveRequestAttachments(
      [
        userMessage([
          { type: "file", attachment: { id: "note", filename: "note.txt", contentType: "text/plain", size: 10, sha256: "abc" } },
          { type: "file", attachment: { id: "pdf", filename: "paper.pdf", contentType: "application/pdf", size: 8, sha256: "abcdef0123456789" } },
        ]),
      ],
      {
        ...options,
        readablePath: (reference) => {
          readPaths.push(reference.id);
          return `/workspace/.harness/attachments/sessions/abc/${reference.id}/paper.pdf`;
        },
      }
    );
    const blocks = resolved.content as Array<Record<string, any>>;
    expect(blocks[0]).toEqual({ type: "text", text: "Attachment note.txt:\nhello note" });
    expect(blocks[1].type).toBe("text");
    expect(blocks[1].text).toContain('"paper.pdf"');
    expect(blocks[1].text).toContain("application/pdf");
    expect(blocks[1].text).toContain("verbatim read-only copy saved at");
    expect(blocks[1].text).toContain(
      "/workspace/.harness/attachments/sessions/abc/pdf/paper.pdf"
    );
    expect(blocks[1].text).toContain("Read that path with your file tools");
    expect(blocks[1].text).toContain(
      "When delegating file work, include this saved path in the delegation prompt; only subagents sharing this execution environment can read it."
    );
    expect(readPaths).toEqual(["pdf"]);
  });

  it("sends only the handle for a text file larger than 32 KiB and never inlines its body", async () => {
    const largeText = "L".repeat(32 * 1024 + 1);
    const read = async (): Promise<AttachmentContent> => {
      throw new Error("the large file must not be read for the handle");
    };
    const [resolved] = await resolveRequestAttachments(
      [
        userMessage([
          {
            type: "file",
            attachment: {
              id: "log",
              filename: "large.log",
              contentType: "text/plain",
              size: largeText.length,
              sha256: "abcdef0123456789",
            },
          },
        ]),
      ],
      {
        read,
        readablePath: (reference) =>
          `/workspace/.harness/attachments/sessions/abc/${reference.id}/large.log`,
      }
    );
    const blocks = resolved.content as Array<Record<string, any>>;
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toContain('"large.log"');
    expect(blocks[0].text).toContain(`${largeText.length} bytes`);
    expect(blocks[0].text).toContain(
      "/workspace/.harness/attachments/sessions/abc/log/large.log"
    );
    expect(blocks[0].text).not.toContain(largeText);
  });

  it("says honestly when the model has no file tools to read a saved path", async () => {
    const [resolved] = await resolveRequestAttachments(
      [
        userMessage([
          {
            type: "file",
            attachment: {
              id: "pdf",
              filename: "paper.pdf",
              contentType: "application/pdf",
              size: 8,
              sha256: "abcdef0123456789",
            },
          },
        ]),
      ],
      {
        ...options,
        hasFileTools: false,
        readablePath: () => "/should/not/be/used.pdf",
      }
    );
    const blocks = resolved.content as Array<Record<string, any>>;
    expect(blocks[0].text).toContain("no file tools");
    expect(blocks[0].text).toContain("do not claim to have read it");
    expect(blocks[0].text).not.toContain("/should/not/be/used.pdf");
  });

  it("replaces an image with a placeholder for a text-only model", async () => {
    const [resolved] = await resolveRequestAttachments(
      [
        userMessage([
          { type: "image", attachment: { id: "img", filename: "pixel.png", contentType: "image/png", size: 70, sha256: "abcdef0123456789" } },
        ]),
      ],
      { ...options, acceptImages: false }
    );
    expect(resolved.content).toEqual([
      { type: "text", text: "[image omitted because this model accepts text only; attachment sha256:abcdef01]" },
    ]);
  });

  it("says an attachment cannot be loaded instead of dropping it", async () => {
    const [resolved] = await resolveRequestAttachments(
      [
        userMessage([
          { type: "file", attachment: { id: "gone", filename: "gone.txt", contentType: "text/plain", size: 4, sha256: "abc" } },
        ]),
      ],
      options
    );
    expect(resolved.content).toEqual([
      { type: "text", text: '[Attachment "gone.txt" could not be loaded for this request.]' },
    ]);
  });

  it("returns messages without attachment blocks unchanged", async () => {
    const plain = userMessage("hi");
    const result = await resolveRequestAttachments([plain], options);
    expect(result[0]).toBe(plain);
  });
});
