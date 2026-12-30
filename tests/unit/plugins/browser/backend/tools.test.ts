import "reflect-metadata";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrowserRecallService } from "../../../../../plugins/browser/src/backend/services/BrowserRecallService";
import { BrowserRuntimeService } from "../../../../../plugins/browser/src/backend/services/BrowserRuntimeService";
import type { IBrowserTool, IBrowserToolOutput } from "../../../../../plugins/browser/src/backend/tools/browser-tool";
import { registerBrowserTools } from "../../../../../plugins/browser/src/backend/tools/register";
import { DEFAULT_BROWSER_SETTINGS, type IBrowserSettings } from "../../../../../plugins/browser/src/shared/index";
import { FakeDriver, type FakePage, launchConfig, type Reply, shopPage } from "./fakes";
import { describe, it, expect, afterAll } from "vitest";

const SHOP = "http://shop.test/";
const TOOL_NAMES = [
  "browser_start",
  "browser_goto",
  "browser_refresh",
  "browser_restore_state",
  "browser_new_tab",
  "browser_switch_tab",
  "browser_close_tab",
  "browser_click",
  "browser_input",
  "browser_reveal_offscreen",
  "browser_scroll_next_screen",
  "browser_scroll_to_page",
  "browser_execute_script",
  "browser_observe",
  "browser_view_elements",
  "browser_wait",
  "browser_recall",
];

const dataDir = mkdtempSync(join(tmpdir(), "browser-tools-"));
afterAll(() => rm(dataDir, { recursive: true, force: true }));

/** The registered tools over a pretended browser, with the log a harness would keep. */
function harness(answer?: Reply) {
  const settings: IBrowserSettings = { ...DEFAULT_BROWSER_SETTINGS };
  const driver = new FakeDriver(answer);
  const runtime = new BrowserRuntimeService();
  runtime.configure({ driver, launchConfig: () => launchConfig });
  const tools = new Map<string, IBrowserTool>();
  const sections: { name: string; order: number; text: string }[] = [];
  const events: { seq: number; type: string; payload: Record<string, any> }[] = [];
  let preStep: (payload: object, next: (value?: unknown) => unknown) => unknown = () => undefined;
  const recall = new BrowserRecallService();
  recall.configure({ history: async () => events, getSession: async () => ({}) });
  const dispose = registerBrowserTools(
    {
      context: undefined as never,
      tools: {
        register: (tool) => {
          tools.set(tool.name, tool);
          return () => void tools.delete(tool.name);
        },
      },
      prompts: {
        section: (section) => {
          sections.push(section);
          return () => void sections.pop();
        },
      },
      bus: {
        register: (_event, _mode, handler) => {
          preStep = handler as typeof preStep;
          return () => undefined;
        },
      },
    },
    {
      runtime,
      settings: async () => settings,
      snapshot: () => settings,
      dataDir,
      recall: (id, input) => recall.recall(id, input),
    }
  );
  const run = async (
    name: string,
    args: Record<string, unknown> = {}
  ): Promise<IBrowserToolOutput & { meta?: any }> => {
    const result = await tools.get(name)!.execute(args, { sessionId: "s1" });
    // The registry stores a copy of the result under this shape.
    events.push({
      seq: events.length,
      type: "tool/result",
      payload: { call: { name }, result: { name, ...structuredClone(result) } },
    });
    return result;
  };
  const step = (turnId: string) => preStep({ sessionId: "s1", turnId }, (value) => value);
  const page = (): FakePage => driver.browsers[0]!.pages[0]!;
  const observation = (result: { meta?: any }) => result.meta.browserContext.observation;
  return { settings, driver, runtime, tools, sections, run, step, page, observation, dispose };
}

describe("browser observations", () => {
  it("[C16] starts with a complete, versioned observation with element and view markers", async () => {
    const { run, observation } = harness(shopPage().answer);
    const result = await run("browser_start", { url: SHOP });
    expect(result.isError).toBeUndefined();
    expect(result.meta.status).toBe("success");
    expect(result.meta.browserContext.version).toBe(1);
    const observed = observation(result);
    expect(observed).toMatchObject({ version: 1, mode: "full", tabId: "tab0", url: SHOP });
    expect(observed.domId).toMatch(/^dom\d+$/);
    expect(observed.runtimeId).not.toBe("");
    expect(observed.output).toMatch(/\[\d+\]<button> Buy <\/button>/);
    expect(observed.output).toMatch(/<\d+><input placeholder='name'>/);
    expect(observed.output).toMatch(/\[view:[a-j]+\]<img alt='pic'>/);
    expect(result.content).toContain(observed.output);
  });

  it("[C17] renders the pruned accessibility tree as markdown, and html by default", async () => {
    const { run, observation } = harness(shopPage().answer);
    await run("browser_start", { url: SHOP });
    const markdown = observation(await run("browser_observe", { format: "markdown" })).output as string;
    const [tree, references] = markdown.split("## Action references");
    expect(tree).toContain("# Shop");
    expect(tree).toContain("BUTTON: Buy");
    expect(tree).toContain("LI: Item 6");
    expect(references).toContain("<button> Buy </button>");
    const html = observation(await run("browser_observe")).output as string;
    expect(html).toMatch(/\[\d+\]<button> Buy <\/button>/);
    expect(html).not.toContain("## Action references");
    expect((await run("browser_observe", { format: "pdf" })).content).toContain("format must be html or markdown");
  });

  it("[C18] sends only what changed after an action, and everything when asked to observe", async () => {
    const shop = shopPage();
    const { run, observation } = harness((method, params) => {
      if (method === "Runtime.evaluate" && params?.["awaitPromise"]) return { result: { value: 1 } };
      return shop.answer(method, params);
    });
    const first = observation(await run("browser_start", { url: SHOP }));
    const same = observation(await run("browser_execute_script", { script: "return 1" }));
    expect([same.mode, same.baseDomId]).toEqual(["nochange", first.domId]);
    shop.changed = true;
    const changed = observation(await run("browser_execute_script", { script: "return 1" }));
    expect([changed.mode, changed.baseDomId]).toEqual(["incremental", same.domId]);
    expect(changed.output).toContain("+|sold");
    expect(changed.output).toContain("-|idle");
    const full = observation(await run("browser_observe"));
    expect(full.mode).toBe("full");
    expect(full).not.toHaveProperty("baseDomId");
  });

  it("[C19] puts what is seen after a navigation in a new visit", async () => {
    const { run, observation } = harness(shopPage().answer);
    const first = observation(await run("browser_start", { url: SHOP }));
    const again = observation(await run("browser_observe"));
    const moved = observation(await run("browser_goto", { url: "http://shop.test/two" }));
    expect(again.visitId).toBe(first.visitId);
    expect(moved.visitId).toMatch(/^[0-9a-f-]{36}$/);
    expect(moved.visitId).not.toBe(first.visitId);
    const { content } = await run("browser_recall", { mode: "bundles" });
    const answer = JSON.parse(content.split("\n")[1]!);
    expect(answer.bundles.map((bundle: { observationIds: string[] }) => bundle.observationIds.length)).toEqual([2, 1]);
    expect(answer.bundles.map((bundle: { visitId: string }) => bundle.visitId)).toEqual([first.visitId, moved.visitId]);
  });
});

describe("browser tools", () => {
  it("[C20] registers the 16 tools in order plus the recall, and the prompt section", () => {
    const { tools, sections, dispose } = harness();
    expect([...tools.keys()]).toEqual(TOOL_NAMES);
    expect(sections).toEqual([expect.objectContaining({ name: "tool:dcf-browser", order: 2050 })]);
    for (const tool of tools.values()) {
      expect(tool.description).not.toBe("");
      expect(tool.definition().parameters).toMatchObject({ type: "object", additionalProperties: false });
    }
    expect(tools.get("browser_click")!.parameters.required).toEqual(["elementIndex"]);
    dispose();
    expect([tools.size, sections.length]).toEqual([0, 0]);
  });

  it("[C21] asks for approval for the 12 tools that act on a page, as the mode says", () => {
    const { tools, settings } = harness();
    const asking = (args: Record<string, unknown> = {}) =>
      TOOL_NAMES.filter((name) => {
        // The harness reads the rule from the definition and calls it on its own.
        const { requiresApprovalFor } = tools.get(name)!.definition();
        return requiresApprovalFor(args);
      });
    const free = ["browser_switch_tab", "browser_observe", "browser_view_elements", "browser_wait", "browser_recall"];
    expect(asking()).toHaveLength(12);
    expect(asking()).toEqual(TOOL_NAMES.filter((name) => !free.includes(name)));
    expect(asking({ guide: true })).not.toContain("browser_execute_script");
    expect(asking({ guide: true, script: "return 1" })).toContain("browser_execute_script");
    settings.approvalMode = "off";
    expect(asking()).toEqual([]);
    settings.approvalMode = "always";
    expect(asking({ guide: true })).toEqual(TOOL_NAMES);
  });

  it("[C12] refuses a second call while one runs for the session", async () => {
    const { run, driver, runtime } = harness();
    const busy: boolean[] = [];
    runtime.subscribe((event) => event.type === "busy" && busy.push(event.busy));
    await runtime.getManager("s1").newTab();
    const [first, second] = await Promise.all([
      run("browser_wait", { seconds: 0.05 }),
      run("browser_goto", { url: SHOP }),
    ]);
    expect(first.content).toContain("Waited 0.05 seconds");
    expect(second.isError).toBe(true);
    expect(second.content).toContain("A browser call is already running for this Session");
    expect(driver.browsers[0]!.pages[0]!.goto).not.toHaveBeenCalled();
    expect(busy).toEqual([true, false]);
  });

  it("[C11] opens no browser for a call whose session ended while it was starting", async () => {
    const { runtime, driver, tools } = harness();
    const call = tools.get("browser_start")!.execute({ url: SHOP }, { sessionId: "s1" });
    await runtime.cleanupSession("s1");
    expect((await call).isError).toBe(true);
    expect(driver.launches).toHaveLength(0);
    expect(runtime.activeSessions).toBe(0);
  });

  it("[C13] asks for a new start on the call after the browser was closed", async () => {
    const { run, driver, runtime } = harness();
    await runtime.getManager("s1").newTab();
    driver.browsers[0]!.connected = false;
    const result = await run("browser_observe");
    expect(result.isError).toBe(true);
    expect(result.content).toContain("Browser was closed. Call browser_start again");
  });

  it("[C22] returns the extraction guide alone, and needs a script or the guide", async () => {
    const { run, driver } = harness();
    const guide = await run("browser_execute_script", { guide: true });
    expect(guide.isError).toBeUndefined();
    expect(guide.content).toContain("__records");
    expect(guide.meta.browserContext).not.toHaveProperty("observation");
    expect((await run("browser_execute_script")).content).toContain("Provide script or guide: true");
    expect(driver.browsers).toHaveLength(0);
  });

  it("[C23] refuses a wait outside the allowed range without waiting", async () => {
    const { run, runtime } = harness();
    await runtime.getManager("s1").newTab();
    for (const seconds of [-1, 301, Number.NaN, Number.POSITIVE_INFINITY, "5"]) {
      const started = Date.now();
      const result = await run("browser_wait", { seconds });
      expect(result.isError).toBe(true);
      expect(result.content).toContain("between 0 and 300");
      expect(Date.now() - started).toBeLessThan(500);
    }
  });

  it("[C24] refuses numbers of a page that changed, and sends no input", async () => {
    const { run, page } = harness(shopPage().answer);
    await run("browser_start", { url: SHOP });
    page().land("http://shop.test/elsewhere");
    const calls: [string, Record<string, unknown>][] = [
      ["browser_click", { elementIndex: 14 }],
      ["browser_input", { elementIndex: 3, text: "x" }],
      ["browser_view_elements", { viewIds: ["ca"] }],
      ["browser_reveal_offscreen", { direction: "down", container: 0 }],
      ["browser_scroll_next_screen", { direction: "down", container: 0 }],
      ["browser_scroll_to_page", { page: 1, container: 0 }],
    ];
    for (const [name, args] of calls) {
      const result = await run(name, args);
      expect(result.isError).toBe(true);
      expect(result.content).toContain(
        "Browser URL changed; call browser_observe before using stale element or container references. No action performed."
      );
    }
    expect(
      page().sessions.flatMap((session) => session.sent.filter(({ method }) => method.startsWith("Input.")))
    ).toEqual([]);
  });

  it("[C25] blocks a site that answers with a challenge and stops the turn after three failures", async () => {
    const shop = shopPage();
    const challenge = "Our systems have detected unusual traffic from your computer network";
    const { run, step, page } = harness((method, params) => {
      const answer = shop.answer(method, params);
      return method === "DOM.getDocument"
        ? JSON.parse(JSON.stringify(answer).replace('"idle"', JSON.stringify(challenge)))
        : answer;
    });
    step("turn-1");
    const first = await run("browser_start", { url: SHOP });
    expect(first.isError).toBe(true);
    expect(first.meta).toMatchObject({ status: "error", browserContext: { accessFailure: "captcha" } });
    expect(first.content).toContain("BROWSER_ACCESS_BLOCKED: captcha");
    expect(step("turn-1")).toBeDefined();
    const visits = page().goto.mock.calls.length;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const again = await run("browser_goto", { url: `${SHOP}other` });
      expect(again.content).toMatch(/^BROWSER_ACCESS_BLOCKED: captcha at http:\/\/shop\.test/);
    }
    expect(page().goto.mock.calls).toHaveLength(visits);
    expect(() => step("turn-1")).toThrow(
      "BROWSER_ACCESS_BLOCKED: Repeated website access failures; stop this task and report the limitation."
    );
    expect(step("turn-2")).toBeDefined();
  });

  it("[C26] saves a long script result and returns its start and its path", async () => {
    const text = Array.from({ length: 150 }, (_line, index) => `row ${index}`).join("\n");
    const { run } = harness((method, params) => {
      if (method === "Runtime.evaluate" && params?.["awaitPromise"]) return { result: { value: "x".repeat(9000) } };
      return shopPage().answer(method, params);
    });
    await run("browser_start", { url: SHOP });
    const { content, meta } = await run("browser_execute_script", { script: "return big()" });
    const path = meta.metadata.scriptResultPath as string;
    expect(path).toMatch(new RegExp(`^${dataDir}/outputs/browser-script-[0-9a-f-]{36}\\.txt$`));
    expect(content).toContain("... output truncated ...");
    expect(content).toContain(path);
    expect(readFileSync(path, "utf8")).toContain("x".repeat(9000));

    const { createOutputLimiter } = await import("../../../../../plugins/browser/src/backend/browser/output-limiter");
    const limiter = createOutputLimiter({ maxLines: 100, maxBytes: 8192, outputDir: join(dataDir, "outputs") });
    const limited = await limiter.output(text);
    expect(limited.content).toContain("row 99\n");
    expect(limited.content).not.toContain("row 100");
    expect(readFileSync(limited.outputPath!, "utf8")).toBe(text);
  });

  it("[C27] saves one image per element found and says when some are missing", async () => {
    const { run, observation } = harness(shopPage().answer);
    const start = observation(await run("browser_start", { url: SHOP }));
    const [, id] = /\[view:([a-j]+)\]/.exec(start.output)!;
    const before = readdirSync(join(dataDir, "outputs")).length;
    const found = await run("browser_view_elements", { viewIds: [id] });
    expect(found.meta.status).toBe("success");
    const [image] = found.meta.images as string[];
    expect(image).toMatch(new RegExp(`^${dataDir}/outputs/view-${id}-[0-9a-f-]{36}\\.jpg$`));
    expect(readFileSync(image!, "utf8")).toBe("jpeg");
    expect(found.content).toContain(image);
    expect((await run("browser_view_elements", { viewIds: [id, "zz"] })).meta.status).toBe("partial");
    const none = await run("browser_view_elements", { viewIds: ["zz"] });
    expect([none.meta.status, none.isError]).toEqual(["error", true]);
    expect(readdirSync(join(dataDir, "outputs"))).toHaveLength(before + 2);
  });

  it("[C28] recalls visits, exact slices and extracted records, and refuses bad arguments", async () => {
    const shop = shopPage();
    const rows = [{ name: "Tea", price: { value: 4 } }, { name: "Cup" }];
    const { run } = harness((method, params) => {
      if (method === "Runtime.evaluate" && params?.["awaitPromise"]) return { result: { value: rows } };
      return shop.answer(method, params);
    });
    await run("browser_start", { url: SHOP });
    await run("browser_execute_script", { script: "return rows()" });
    const recall = async (args: object) => {
      const result = await run("browser_recall", args as Record<string, unknown>);
      return { ...result, answer: result.isError ? undefined : JSON.parse(result.content.split("\n")[1]!) };
    };
    const { answer: list } = await recall({ mode: "bundles" });
    expect(list.bundles).toEqual([
      expect.objectContaining({ tabId: "tab0", url: SHOP, firstEventSeq: 0, lastEventSeq: 1 }),
    ]);
    const [bundle] = list.bundles;
    const { answer: visit } = await recall({ bundleId: bundle.id });
    expect(visit.observations.map((source: { eventSeq: number }) => source.eventSeq)).toEqual([0, 1]);

    const observationId = bundle.observationIds[1];
    const { answer: slice } = await recall({ observationId, query: "Item 3", limit: 50 });
    expect(slice.observation.content).toHaveLength(50);
    expect(slice.nextOffset).toBe(50);
    const [span] = slice.sourceSpans;
    expect(span.value).toBe("Item 3");
    const { answer: exact } = await recall({ observationId, offset: span.sourceRef.start, limit: 6 });
    expect(exact.observation.content).toBe("Item 3");
    expect(
      slice.sourceRecords[0].fields.map((field: { name: string; value: unknown }) => [field.name, field.value])
    ).toEqual([
      ["/name", "Tea"],
      ["/price/value", 4],
    ]);
    const { answer: records } = await recall({ mode: "records" });
    expect(records).toMatchObject({ total: 2, nextOffset: null });

    for (const bad of [
      { mode: "facts" },
      { limit: 31 },
      { observationId: "obs-none" },
      { observationId, limit: 12001 },
      { offset: -1 },
    ]) {
      expect((await recall(bad)).isError).toBe(true);
    }
  });

  it("[C9] answers with an error while the browser is turned off", async () => {
    const { run, settings, driver } = harness();
    settings.enabled = false;
    for (const name of ["browser_start", "browser_recall"]) {
      const result = await run(name, { url: SHOP });
      expect(result.isError).toBe(true);
      expect(result.content).toContain("the browser is disabled");
    }
    expect(driver.browsers).toHaveLength(0);
  });

  it("stops a call that takes longer than the limit, and runs the next one", async () => {
    const { run, settings, runtime, page } = harness();
    settings.toolTimeoutMs = 30;
    await runtime.getManager("s1").newTab();
    page().goto.mockImplementationOnce(() => new Promise(() => undefined));
    const stuck = await run("browser_goto", { url: SHOP });
    expect(stuck.isError).toBe(true);
    expect(stuck.content).toMatch(/timeout|aborted/i);
    expect((await run("browser_wait", { seconds: 0 })).isError).toBeUndefined();
  });
});
