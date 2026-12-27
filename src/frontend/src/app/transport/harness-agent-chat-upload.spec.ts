import { TestBed } from "@angular/core/testing";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessConversationService } from "@decaf-ts/harness-workspaces/ui/shell";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HarnessApiClient } from "../services/harness-api.client";
import { HarnessAgentChatTransport } from "./harness-agent-chat.transport";

const handlers = {
  onEvent: () => undefined,
  onTerminal: () => undefined,
  onError: () => undefined,
};

function apiStub() {
  return {
    ensureSession: vi.fn(async () => ({ sessionId: "s1" })),
    uploadAttachment: vi.fn(async () => ({ id: "att-1" })),
    historyPage: vi.fn(async () => ({ sessionId: "s1", records: [], hasMore: false, cursor: -1 })),
    sendMessage: vi.fn(async () => "user-1"),
  };
}

function mount(api: ReturnType<typeof apiStub>): {
  transport: HarnessAgentChatTransport;
  observe: ReturnType<typeof vi.fn>;
} {
  const observe = vi.fn(() => () => undefined);
  TestBed.configureTestingModule({
    providers: [
      HarnessAgentChatTransport,
      { provide: HarnessApiClient, useValue: api },
      { provide: HARNESS_UPDATES, useValue: { observe } },
      {
        provide: DcfHarnessConversationService,
        useValue: {
          workspaceOf: () => undefined,
          activeWorkspaceId: () => undefined,
          recordLiveFrame: () => undefined,
          followedStreamOpens: () => undefined,
        },
      },
    ],
  });
  return { transport: TestBed.inject(HarnessAgentChatTransport), observe };
}

describe("HarnessAgentChatTransport attachment upload", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it("uploads a staged file once and reuses the server id on another upload", async () => {
    const api = apiStub();
    const { transport } = mount(api);
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    const staged = { id: "attachment:1", name: "notes.txt", mime: "text/plain", size: 5, file };

    const uploaded = await transport.uploadAttachments([staged]);
    const again = await transport.uploadAttachments(uploaded);

    expect(api.uploadAttachment).toHaveBeenCalledExactlyOnceWith(file);
    expect(uploaded[0].attachmentId).toBe("att-1");
    expect(again[0].attachmentId).toBe("att-1");
  });

  it("refuses an attachment that has neither a file nor a server id", async () => {
    const api = apiStub();
    const { transport } = mount(api);

    await expect(
      transport.uploadAttachments([{ id: "attachment:1", name: "notes.txt", mime: "text/plain", size: 5 }])
    ).rejects.toBeInstanceOf(HarnessError);
  });

  it("refuses an old persisted entry whose file serialized to an empty object", async () => {
    const api = apiStub();
    const { transport } = mount(api);

    await expect(
      transport.uploadAttachments([
        {
          id: "attachment:1",
          name: "old.png",
          mime: "image/png",
          size: 5,
          file: {} as File,
        },
      ])
    ).rejects.toMatchObject({ code: 400 });
    expect(api.uploadAttachment).not.toHaveBeenCalled();
  });

  it("refuses an image that cannot be decoded before uploading or sending", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new Error("decode failed");
      })
    );
    const api = apiStub();
    const { transport } = mount(api);
    const broken = new File(["not an image"], "broken.png", { type: "image/png" });

    await expect(
      transport.uploadAttachments([
        {
          id: "attachment:1",
          name: "broken.png",
          mime: "image/png",
          size: broken.size,
          file: broken,
        },
      ])
    ).rejects.toMatchObject({
      code: 400,
      message: expect.stringMatching(/could not be (decoded|opened)/i),
    });
    expect(api.uploadAttachment).not.toHaveBeenCalled();
  });

  it("uploads the bytes before the message and sends only the server id", async () => {
    const api = apiStub();
    const order: string[] = [];
    api.uploadAttachment.mockImplementation(async () => {
      order.push("upload");
      return { id: "att-1" };
    });
    api.ensureSession.mockImplementation(async () => {
      order.push("session");
      return { sessionId: "s1" };
    });
    api.sendMessage.mockImplementation(async () => {
      order.push("message");
      return "user-1";
    });
    const { transport, observe } = mount(api);
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });

    const descriptor = await transport.send(
      {
        message: "read this",
        attachments: [
          {
            id: "attachment:1",
            name: "notes.txt",
            mime: "text/plain",
            size: 5,
            file,
          },
        ],
        knowledgeSourceIds: [],
        sessionId: "s1",
        userId: null,
      },
      handlers
    );

    expect(descriptor.runId).toContain("harness:s1:");
    expect(order.indexOf("upload")).toBeLessThan(order.indexOf("session"));
    expect(order.indexOf("session")).toBeLessThan(order.indexOf("message"));
    expect(observe).toHaveBeenCalledWith("Session", "s1", expect.any(Function), { hidden: true });
    expect(api.sendMessage).toHaveBeenCalledWith("s1", "read this", undefined, [{ id: "att-1" }]);
  });

  it("sends and opens nothing when the upload fails", async () => {
    const api = apiStub();
    api.uploadAttachment.mockRejectedValue(
      new HarnessError("Attachment is too large", "AttachmentTooLargeError", 413)
    );
    const { transport, observe } = mount(api);
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });

    await expect(
      transport.send(
        {
          message: "read this",
          attachments: [
            { id: "attachment:1", name: "notes.txt", mime: "text/plain", size: 5, file },
          ],
          knowledgeSourceIds: [],
          sessionId: "s1",
          userId: null,
        },
        handlers
      )
    ).rejects.toMatchObject({ code: 413 });
    expect(api.ensureSession).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
    expect(api.sendMessage).not.toHaveBeenCalled();
  });
});
