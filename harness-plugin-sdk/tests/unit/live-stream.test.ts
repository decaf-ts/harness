/**
 * @module harness-plugin-sdk/tests/unit/live-stream.test
 * @summary What the base class of a live stream does for a plugin: follow an Observable, the order,
 * its end and its failure, and the reading of a required text.
 */
import { Subject } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { LiveStream, requiredText, type LiveLink, type LiveMessage } from "../../src/backend";
import { createMockBundleContext } from "../../src/testing/bundle-context";

class Followed extends LiveStream<void, string> {
  readonly name = "followed";
  constructor(private readonly source: Subject<LiveMessage<string>>, private readonly ordered = false) {
    super();
  }
  params(): void {
    return undefined;
  }
  connect(_: void, link: LiveLink<string>): () => void {
    return this.follow(this.source, link);
  }
  protected override seqOf(message: LiveMessage<string>): number | undefined {
    return this.ordered ? Number(message.id) : super.seqOf(message);
  }
}

function link(after?: number) {
  return { after, send: vi.fn(() => true), end: vi.fn(), destroy: vi.fn() } as unknown as LiveLink<string> & {
    send: ReturnType<typeof vi.fn>;
  };
}

describe("LiveStream", () => {
  it("follows an Observable until it is stopped", () => {
    const source = new Subject<LiveMessage<string>>();
    const page = link();
    const stop = new Followed(source).connect(undefined, page);
    source.next({ data: "a", type: "notice", id: "7" });
    expect(page.send).toHaveBeenCalledWith("a", { event: "notice", seq: undefined });
    stop();
    expect(source.observed).toBe(false);
  });

  it("follows from the order after the last one the page has, each once", () => {
    const source = new Subject<LiveMessage<string>>();
    const page = link(12);
    new Followed(source, true).connect(undefined, page);
    for (const id of [11, 12, 13, 13, 14]) source.next({ data: `n${id}`, id: String(id) });
    expect(page.send.mock.calls.map(([data]) => data)).toEqual(["n13", "n14"]);
  });

  it("its end ends the stream, its failure lets the page open it again", () => {
    const [ended, failed] = [link(), link()];
    const [first, second] = [new Subject<LiveMessage<string>>(), new Subject<LiveMessage<string>>()];
    new Followed(first).connect(undefined, ended);
    new Followed(second).connect(undefined, failed);
    first.complete();
    second.error(new Error("source"));
    expect(ended.end).toHaveBeenCalledTimes(1);
    expect(failed.destroy).toHaveBeenCalledTimes(1);
  });

  it("requires a text with a 400", () => {
    expect(requiredText({ client: "a" }, "client")).toBe("a");
    for (const raw of [undefined, null, {}, { client: "" }, { client: "  " }, { client: 3 }, "client"]) {
      expect(() => requiredText(raw, "client")).toThrow(expect.objectContaining({ code: 400 }));
    }
  });

  it("the mock context records the registration", () => {
    const context = createMockBundleContext();
    const stream = new Followed(new Subject());
    context.registerLive(stream);
    expect(context.calls).toEqual([{ service: "server", method: "registerLive", args: [stream] }]);
  });
});
