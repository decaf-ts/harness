/**
 * @module harness-browser/backend/screencast/view
 * @description One browser view: a page streamed to a panel, and the panel's input to the page.
 */
import { BROWSER_AUTH_TIMEOUT_MS, SCREENCAST_QUALITY, SCREENCAST_SETTLE_MS } from "../../shared/constants.js";
import { BrowserUrlBlockedError } from "../../shared/errors.js";
import type {
  BrowserClientCommand,
  BrowserServerEvent,
  IBrowserMouseCommand,
  IBrowserResizeCommand,
  IBrowserSelectEvent,
} from "../../shared/protocol.js";
import type { BrowserUrlVerdict } from "../../shared/url-policy.js";
import type { IBrowserViewSink } from "../../shared/view-source.js";
import type { DriverHandler, ICdpSession, IDriverPage } from "../browser/driver.js";
import { cdpWindowIo, fitWindow, type Size } from "../browser/window-fit.js";
import {
  clampViewport,
  FramePacer,
  inspectEvents,
  type IViewport,
  keyEvents,
  MotionTracker,
  mouseParams,
  screencastParams,
  wheelParams,
} from "./core.js";
import { designRuntimeSource } from "./design-runtime.js";
import {
  cursorAtExpression,
  inspectDrainExpression,
  inspectOffExpression,
  inspectOnExpression,
  selectAnswerExpression,
  selectAtExpression,
} from "./page-scripts.js";
import { originOf, type PermissionStore } from "./permissions.js";
import { ViewPermissions } from "./view-permissions.js";

/** Tab a view can look at. */
export interface IScreencastTab {
  readonly id: string;
  readonly page: IDriverPage;
  readonly cdpSession: ICdpSession;
  /** Set while the tab has not loaded the address it came back with. */
  readonly pending?: { readonly url: string };
}

/** How a view is bound to a tab. */
export interface IViewBinding {
  /** The agent's browser: the view opens a protocol session of its own and never changes the page's rules. */
  readonly shared: boolean;
  /** Whether the browser is headless, so that its window can be fitted to the panel. */
  readonly headless: boolean;
}

/** What a view needs from its registry. */
export interface IViewDeps {
  policy(url: string): Promise<BrowserUrlVerdict>;
  permissions(): PermissionStore;
  /** Diagnostics; never receives credentials nor page data. */
  log(message: string): void;
}

const CURSOR_EVERY_MS = 100;
const quiet = (): undefined => undefined;

/** The value of an expression evaluated in the page. */
async function evaluate<T>(cdp: ICdpSession, expression: string): Promise<T | undefined> {
  const reply = await cdp.send("Runtime.evaluate", { expression, returnByValue: true });
  return reply?.result?.value as T | undefined;
}

/**
 * @description Streams one page to one viewer.
 * @summary The registry decides which tab the view shows and when it ends; the view owns the
 * screencast, the input, the element selection, the sign-in questions and the site permissions.
 * @param {string} viewId - view id.
 * @param {IViewDeps} deps - collaborators.
 * @class ScreencastView
 */
export class ScreencastView {
  viewport: IViewport = { w: 1280, h: 800, dpr: 1 };
  private viewer: IBrowserViewSink | undefined;
  private stopDrain: (() => void) | undefined;
  /** Changes with every bind and unbind: a bind that waited for an older one stops. */
  private turn = 0;
  private bound: { tab: IScreencastTab; cdp: ICdpSession; binding: IViewBinding; mainFrame?: string } | undefined;
  private readonly listeners: (() => void)[] = [];
  private pacer: FramePacer | undefined;
  private motion = new MotionTracker();
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private fixed = false;
  private emulated = false;
  private pageSize: Size = { w: 1280, h: 800 };
  private frames = 0;
  private loading = false;
  private lastState = "";
  private lastOrigin = "";
  private cursor = "default";
  private cursorAt = 0;
  private inspecting = false;
  private paused = false;
  private resizing: Promise<void> | undefined;
  private waitingResize: IBrowserResizeCommand | undefined;
  /** A press on its way to the page; its release waits for it. */
  private pressing: Promise<unknown> = Promise.resolve();
  /** The press opened a list drawn by the viewer: its release is not for the page. */
  private swallowRelease = false;
  /** Sign-in questions of the page, oldest first; the viewer answers the first one. */
  private readonly challenges = new Map<
    string,
    { origin: string; realm: string; timer: ReturnType<typeof setTimeout> }
  >();
  private readonly permissions: ViewPermissions;

  constructor(
    readonly viewId: string,
    private readonly deps: IViewDeps
  ) {
    const attached = (): boolean => this.viewer !== undefined;
    const shared = (): boolean => this.bound?.binding.shared === true;
    this.permissions = new ViewPermissions(
      {
        get attached() {
          return attached();
        },
        get shared() {
          return shared();
        },
        send: (event) => this.send(event),
      },
      () => deps.permissions()
    );
  }

  /** Tab shown now. */
  get tab(): IScreencastTab | undefined {
    return this.bound?.tab;
  }

  /** Viewer attached now. */
  get sink(): IBrowserViewSink | undefined {
    return this.viewer;
  }

  /** Sends an event to the viewer, if there is one; false when it is not keeping up. */
  send(event: BrowserServerEvent): boolean {
    return this.viewer?.send(event) ?? true;
  }

  /** Changes the viewer. What the previous one asked of the page ends with it. */
  setSink(sink: IBrowserViewSink | undefined): void {
    this.stopDrain?.();
    this.viewer = sink;
    this.stopDrain = sink?.onDrain?.(() => this.pacer?.resume());
    this.paused = false;
    this.waitingResize = undefined;
    const cdp = this.bound?.cdp;
    if (this.inspecting && cdp !== undefined) void evaluate(cdp, inspectOffExpression()).catch(quiet);
    this.inspecting = false;
    if (sink !== undefined) return;
    this.stopPacer();
    if (cdp !== undefined) void cdp.send("Page.stopScreencast").catch(quiet);
  }

  /**
   * @description Show a tab.
   * @summary It stops without an error when the view leaves the tab meanwhile.
   * @param {IScreencastTab} tab - tab to show.
   * @param {IViewBinding} binding - how the view is bound to it.
   * @throws {Error} when an owned page cannot be guarded or the screencast does not start.
   */
  async bind(tab: IScreencastTab, binding: IViewBinding): Promise<void> {
    this.turn += 1;
    const { turn } = this;
    const left = (): boolean => this.turn !== turn;
    const cdp = binding.shared ? await tab.page.createCDPSession() : tab.cdpSession;
    if (left()) {
      if (binding.shared) await cdp.detach().catch(quiet);
      return;
    }
    this.bound = { tab, cdp, binding };
    this.frames = 0;
    this.lastState = "";
    this.listenToSession(cdp, tab);
    this.listenToPage(tab);
    await cdp.send("Page.enable").catch(quiet);
    const mainFrame = (await cdp.send("Page.getFrameTree").catch(quiet))?.frameTree?.frame?.id as string | undefined;
    // From here on, what was set was already released by the unbind.
    if (left()) return;
    if (mainFrame === undefined && !binding.shared) throw new Error("The main frame of the page is unknown");
    this.bound = { tab, cdp, binding, ...(mainFrame === undefined ? {} : { mainFrame }) };
    // Only documents are paused, for the sign-in questions and, on an owned page, the URL policy.
    const patterns = [{ urlPattern: "*", resourceType: "Document", requestStage: "Request" }];
    const guarded = cdp.send("Fetch.enable", { patterns, handleAuthRequests: true });
    if (binding.shared) await guarded.catch(quiet);
    else await guarded;
    if (left()) return;
    this.permissions.install(tab, cdp);
    if (this.inspecting) await this.setInspection(true);
    if (!left()) await this.refresh();
  }

  /** Stops showing the tab and releases the session of a shared view; the page stays open. */
  async unbind(): Promise<void> {
    this.turn += 1;
    const { bound } = this;
    for (const stop of this.listeners.splice(0)) stop();
    this.stopPacer();
    for (const id of [...this.challenges.keys()]) this.dropChallenge(id);
    if (bound === undefined) return;
    this.permissions.leave(bound.tab, bound.cdp);
    this.bound = undefined;
    this.emulated = false;
    if (this.inspecting) await evaluate(bound.cdp, inspectOffExpression()).catch(quiet);
    await bound.cdp.send("Page.stopScreencast").catch(quiet);
    if (bound.binding.shared) await bound.cdp.detach().catch(quiet);
  }

  /** Ends the view. */
  async dispose(): Promise<void> {
    await this.unbind();
    this.permissions.dispose();
    this.setSink(undefined);
  }

  /** Installs the permission script on a tab the view does not show. */
  watchPermissions(tab: IScreencastTab): void {
    this.permissions.install(tab, tab.cdpSession);
  }

  /** Fits the page to the panel and sends everything a viewer needs to draw it. */
  async refresh(): Promise<void> {
    await this.applyViewport();
    await this.startScreencast();
    void this.still();
    await this.sendState(true);
    this.permissions.showCurrent();
  }

  /**
   * @description Load an address in the page shown.
   * @param {string} url - address that already passed the policy.
   */
  async navigate(url: string): Promise<void> {
    const { bound } = this;
    if (bound === undefined) return;
    try {
      await bound.tab.page.goto(url, { waitUntil: "domcontentloaded" });
    } catch (error) {
      const message = error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);
      // A navigation replaced by a newer one, or refused by the policy, is not a failure to report.
      if (!/BLOCKED_BY_CLIENT|ERR_ABORTED|interrupted by another navigation/.test(message)) {
        this.send({ t: "error", code: "nav-failed", message });
      }
    }
  }

  /**
   * @description Check an address against the policy, telling the viewer when it is refused.
   * @param {string} url - address to check.
   * @returns {Promise<string>} the normalized address.
   * @throws {BrowserUrlBlockedError} when the policy refuses it.
   */
  async allow(url: string): Promise<string> {
    const verdict = await this.deps.policy(url);
    if (verdict.ok) return verdict.url;
    this.send({ t: "error", code: "url-blocked", message: verdict.reason });
    throw new BrowserUrlBlockedError("The address is not allowed in the browser view", verdict.reason);
  }

  /**
   * @description Run a panel command on the page shown; without a page only the inspection mode is kept.
   * @param {BrowserClientCommand} command - panel command.
   * @throws {BrowserUrlBlockedError} when a navigation is refused by the policy.
   */
  async run(command: BrowserClientCommand): Promise<void> {
    if (command.t === "inspect") return this.setInspection(command.on);
    if (command.t === "nav") {
      const url = await this.allow(command.url);
      // The stream tells how the page loads; the command does not wait for it.
      void this.navigate(url);
      return;
    }
    if (this.bound === undefined) return;
    const { tab, cdp } = this.bound;
    try {
      await this.dispatch(tab, cdp, command);
    } catch {
      // The page went away while the user was acting on it; the stream tells what replaced it.
      this.deps.log(`The "${command.t}" command did not reach the page`);
    }
  }

  private async dispatch(tab: IScreencastTab, cdp: ICdpSession, command: BrowserClientCommand): Promise<void> {
    switch (command.t) {
      case "back":
        void tab.page.goBack().catch(quiet);
        return;
      case "forward":
        void tab.page.goForward().catch(quiet);
        return;
      case "reload":
        void tab.page.reload().catch(quiet);
        return;
      case "live":
        return command.on ? this.resume() : this.pause(cdp);
      case "resize":
        return this.resize(command);
      case "mouse":
        return this.mouse(cdp, command);
      case "wheel":
        this.motion.wheel(Date.now());
        await cdp.send("Input.dispatchMouseEvent", wheelParams(command));
        return;
      case "key":
        for (const event of keyEvents(command)) await cdp.send("Input.dispatchKeyEvent", event);
        // Escape in the page ends the element selection there.
        return this.drainInspection(cdp);
      case "text":
        await cdp.send("Input.insertText", { text: command.text });
        return;
      case "dialog-answer":
        await cdp.send("Page.handleJavaScriptDialog", {
          accept: command.accept,
          ...(command.text === undefined ? {} : { promptText: command.text }),
        });
        return;
      case "auth-answer": {
        const { username, password } = command;
        return this.answerChallenge(cdp, { response: "ProvideCredentials", username, password });
      }
      case "auth-cancel":
        return this.answerChallenge(cdp, { response: "CancelAuth" });
      case "select-answer":
        await evaluate(cdp, selectAnswerExpression(command.value));
        return;
      case "perm-list":
      case "perm-set":
      case "perm-reset":
      case "perm-answer":
        return this.permissions.command(cdp, tab.page.url(), command);
      default:
        return;
    }
  }

  private listenToSession(cdp: ICdpSession, tab: IScreencastTab): void {
    const listen = (event: string, handler: DriverHandler): void => {
      cdp.on(event, handler);
      this.listeners.push(() => cdp.off(event, handler));
    };
    listen("Page.screencastFrame", (payload) => this.onFrame(cdp, payload));
    listen("Page.javascriptDialogOpening", ({ type, message, defaultPrompt }) => {
      this.send({ t: "dialog", kind: type, message, defaultPrompt: defaultPrompt ?? "" });
    });
    listen("Fetch.authRequired", ({ requestId, authChallenge }) => {
      this.holdChallenge(cdp, requestId, authChallenge?.origin ?? "", authChallenge?.realm ?? "");
    });
    listen("Fetch.requestPaused", (payload) => void this.onRequest(cdp, tab, payload).catch(quiet));
    listen("Page.frameStoppedLoading", ({ frameId }) => {
      if (frameId === this.bound?.mainFrame) this.setLoading(tab, false);
    });
  }

  private listenToPage(tab: IScreencastTab): void {
    const { page } = tab;
    const landed = (frame: unknown): void => {
      if (frame !== page.mainFrame()) return;
      void this.sendState(false);
      this.reapplyInspection(tab);
    };
    const ready = (): void => {
      this.setLoading(tab, false);
      this.reapplyInspection(tab);
    };
    page.on("framenavigated", landed);
    page.on("domcontentloaded", ready);
    this.listeners.push(
      () => page.off("framenavigated", landed),
      () => page.off("domcontentloaded", ready)
    );
  }

  /** Lets a paused document go on, except a main-frame address the policy of an owned page refuses. */
  private async onRequest(
    cdp: ICdpSession,
    tab: IScreencastTab,
    { requestId, request, frameId }: { requestId: string; request?: { url: string }; frameId?: string }
  ): Promise<void> {
    if (frameId !== undefined && frameId === this.bound?.mainFrame) {
      const verdict = this.bound.binding.shared ? undefined : await this.deps.policy(request?.url ?? "");
      if (verdict?.ok === false) {
        await cdp.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
        this.send({ t: "error", code: "url-blocked", message: verdict.reason });
        return;
      }
      this.setLoading(tab, true);
    }
    await cdp.send("Fetch.continueRequest", { requestId });
  }

  private setLoading(tab: IScreencastTab, loading: boolean): void {
    if (this.bound?.tab !== tab || this.loading === loading) return;
    this.loading = loading;
    void this.sendState(false);
  }

  // Frames

  private onFrame(
    cdp: ICdpSession,
    payload: { data: string; sessionId: number; metadata?: { deviceWidth?: number; deviceHeight?: number } }
  ): void {
    const ack = (): void => {
      void cdp.send("Page.screencastFrameAck", { sessionId: payload.sessionId }).catch(quiet);
    };
    if (this.pacer === undefined) {
      ack();
      return;
    }
    this.frames += 1;
    this.pageSize = {
      w: Math.round(payload.metadata?.deviceWidth ?? this.pageSize.w),
      h: Math.round(payload.metadata?.deviceHeight ?? this.pageSize.h),
    };
    if (this.motion.frame(Date.now())) void this.castAgain(cdp);
    if (this.motion.motion) {
      clearTimeout(this.settleTimer);
      this.settleTimer = setTimeout(() => {
        if (this.motion.settle()) void this.castAgain(cdp).then(() => this.still());
      }, SCREENCAST_SETTLE_MS);
    }
    this.pacer.push({ data: payload.data, ...this.pageSize }, ack);
  }

  private stopPacer(): void {
    clearTimeout(this.settleTimer);
    this.pacer?.dispose();
    this.pacer = undefined;
  }

  private async startScreencast(): Promise<void> {
    const cdp = this.bound?.cdp;
    if (cdp === undefined || this.viewer === undefined || this.paused) return;
    this.stopPacer();
    const pacer = new FramePacer((seq, { data, w, h }) => this.send({ t: "frame", seq, w, h, jpeg: data }));
    this.pacer = pacer;
    await cdp.send("Page.stopScreencast").catch(quiet);
    // The viewer or the page left, or a newer start took over.
    if (this.pacer !== pacer) return;
    await cdp.send("Page.startScreencast", screencastParams(this.viewport, this.motion.motion));
  }

  /** The page started or stopped scrolling: the frames change size. */
  private async castAgain(cdp: ICdpSession): Promise<void> {
    const { pacer } = this;
    if (this.bound?.cdp !== cdp || pacer === undefined) return;
    await cdp.send("Page.stopScreencast").catch(quiet);
    if (this.pacer !== pacer) return;
    await cdp.send("Page.startScreencast", screencastParams(this.viewport, this.motion.motion)).catch(quiet);
  }

  /** A page that does not repaint sends no frame, so a picture of it follows every start. */
  private async still(): Promise<void> {
    const { pacer, frames } = this;
    const cdp = this.bound?.cdp;
    if (cdp === undefined || pacer === undefined) return;
    const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: SCREENCAST_QUALITY }).catch(quiet);
    // A live frame that arrived meanwhile is newer than this picture.
    if (typeof shot?.data !== "string" || this.pacer !== pacer || this.frames !== frames) return;
    pacer.push({ data: shot.data, ...this.pageSize });
  }

  // Size

  /**
   * Makes the page as large as the panel: a fixed size is emulated, a headless window is resized,
   * and a visible window is left to its user.
   */
  private async applyViewport(): Promise<void> {
    if (this.bound === undefined) return;
    const { cdp, binding } = this.bound;
    const { w, h, dpr } = this.viewport;
    const emulate = async (): Promise<void> => {
      const size = { width: w, height: h, deviceScaleFactor: dpr, mobile: false };
      await cdp.send("Emulation.setDeviceMetricsOverride", size);
      this.emulated = true;
      this.pageSize = { w, h };
    };
    if (this.fixed) return emulate();
    if (this.emulated) {
      await cdp.send("Emulation.clearDeviceMetricsOverride").catch(quiet);
      this.emulated = false;
    }
    const io = cdpWindowIo((method, params) => cdp.send(method, params));
    if (!binding.headless) {
      this.pageSize = (await io.measure().catch(quiet)) ?? this.pageSize;
      return;
    }
    const fitted = await fitWindow({ w, h }, io).catch(quiet);
    if (fitted === undefined) await emulate();
    else this.pageSize = fitted;
  }

  /** Applies one size at a time; of the sizes that arrive meanwhile only the last one matters. */
  private async resize(command: IBrowserResizeCommand): Promise<void> {
    this.waitingResize = command;
    if (this.paused) return;
    this.resizing ??= (async () => {
      try {
        for (let next = this.takeResize(); next !== undefined; next = this.takeResize()) {
          this.viewport = clampViewport(next);
          this.fixed = next.fixed;
          await this.applyViewport();
          await this.startScreencast();
          void this.still();
        }
      } finally {
        this.resizing = undefined;
      }
    })();
    return this.resizing;
  }

  private takeResize(): IBrowserResizeCommand | undefined {
    const next = this.paused ? undefined : this.waitingResize;
    if (next !== undefined) this.waitingResize = undefined;
    return next;
  }

  private async pause(cdp: ICdpSession): Promise<void> {
    if (this.paused) return;
    this.paused = true;
    this.stopPacer();
    await cdp.send("Page.stopScreencast").catch(quiet);
  }

  private async resume(): Promise<void> {
    if (!this.paused) return;
    this.paused = false;
    if (this.waitingResize !== undefined) return this.resize(this.waitingResize);
    await this.startScreencast();
    void this.still();
  }

  // Input

  private async mouse(cdp: ICdpSession, command: IBrowserMouseCommand): Promise<void> {
    if (command.k === "down" && command.button === "left") {
      const press = this.press(cdp, command);
      this.pressing = press.catch(quiet);
      return press;
    }
    if (command.k === "move") void this.updateCursor(cdp, command.x, command.y).catch(quiet);
    if (command.k === "up") {
      // Sent before its press, a release would reach the page alone.
      await this.pressing;
      if (this.swallowRelease) {
        this.swallowRelease = false;
        return;
      }
    }
    await cdp.send("Input.dispatchMouseEvent", mouseParams(command));
    if (command.k === "up") await this.drainInspection(cdp);
  }

  /** A native select list is not part of the screencast: the viewer draws it instead of the page. */
  private async press(cdp: ICdpSession, command: IBrowserMouseCommand): Promise<void> {
    this.swallowRelease = false;
    const popup = await evaluate<Omit<IBrowserSelectEvent, "t"> | null>(
      cdp,
      selectAtExpression(command.x, command.y)
    ).catch(quiet);
    if (popup) {
      this.swallowRelease = true;
      this.send({ t: "select", options: popup.options, selected: popup.selected, rect: popup.rect });
      return;
    }
    await cdp.send("Input.dispatchMouseEvent", mouseParams(command));
  }

  private async updateCursor(cdp: ICdpSession, x: number, y: number): Promise<void> {
    const now = Date.now();
    if (now - this.cursorAt < CURSOR_EVERY_MS) return;
    this.cursorAt = now;
    const cursor = await evaluate<string>(cdp, cursorAtExpression(x, y));
    if (typeof cursor !== "string" || cursor === this.cursor) return;
    this.cursor = cursor;
    this.send({ t: "cursor", cursor });
  }

  // Element selection

  private async setInspection(on: boolean): Promise<void> {
    this.inspecting = on;
    const cdp = this.bound?.cdp;
    if (cdp === undefined) return;
    if (on) await evaluate(cdp, designRuntimeSource()).catch(quiet);
    await evaluate(cdp, on ? inspectOnExpression() : inspectOffExpression()).catch(quiet);
    this.send({ t: "inspect", on });
  }

  /** A new document has no selection runtime: it gets one while the mode is on. */
  private reapplyInspection(tab: IScreencastTab): void {
    if (this.inspecting && this.bound?.tab === tab) void this.setInspection(true);
  }

  private async drainInspection(cdp: ICdpSession): Promise<void> {
    if (!this.inspecting) return;
    const text = await evaluate<string>(cdp, inspectDrainExpression()).catch(quiet);
    if (text === undefined || this.bound?.cdp !== cdp) return;
    for (const event of inspectEvents(text)) {
      if (event.type === "pick") {
        this.send({ t: "inspect-pick", item: event.item });
        continue;
      }
      this.inspecting = false;
      this.send({ t: "inspect", on: false });
    }
  }

  // Sign-in questions

  /** Holds a sign-in question for the viewer; unanswered, the browser handles it as usual. */
  private holdChallenge(cdp: ICdpSession, requestId: string, origin: string, realm: string): void {
    const giveUp = (): void => {
      const authChallengeResponse = { response: "Default" };
      void cdp.send("Fetch.continueWithAuth", { requestId, authChallengeResponse }).catch(quiet);
    };
    if (this.viewer === undefined) {
      giveUp();
      return;
    }
    const timer = setTimeout(() => {
      const shown = this.challenges.keys().next().value === requestId;
      this.challenges.delete(requestId);
      giveUp();
      if (!shown) return;
      this.send({ t: "auth-end" });
      this.showChallenge();
    }, BROWSER_AUTH_TIMEOUT_MS);
    this.challenges.set(requestId, { origin, realm, timer });
    if (this.challenges.size === 1) this.showChallenge();
  }

  private showChallenge(): void {
    const next = this.challenges.values().next().value;
    if (next !== undefined) this.send({ t: "auth", origin: next.origin, realm: next.realm });
  }

  private dropChallenge(requestId: string): void {
    clearTimeout(this.challenges.get(requestId)?.timer);
    this.challenges.delete(requestId);
  }

  private async answerChallenge(cdp: ICdpSession, authChallengeResponse: Record<string, unknown>): Promise<void> {
    const requestId = this.challenges.keys().next().value;
    if (requestId === undefined) return;
    this.dropChallenge(requestId);
    await cdp.send("Fetch.continueWithAuth", { requestId, authChallengeResponse });
    this.showChallenge();
  }

  // State

  private async sendState(force: boolean): Promise<void> {
    if (this.bound === undefined) return;
    const { tab, cdp } = this.bound;
    const title = await tab.page.title().catch(() => "");
    const history = await cdp.send("Page.getNavigationHistory").catch(quiet);
    if (this.bound?.tab !== tab) return;
    // A tab that did not load yet shows the address it has to load.
    const url = tab.pending?.url ?? tab.page.url();
    const canBack = history?.currentIndex > 0;
    const canForward = history !== undefined && history.currentIndex < history.entries.length - 1;
    const state = { t: "state" as const, url, title, loading: this.loading, canBack, canForward };
    const signature = JSON.stringify(state);
    if (!force && signature === this.lastState) return;
    this.lastState = signature;
    this.send(state);
    // The permission mark of the panel follows the page.
    const origin = originOf(url) ?? "";
    if (origin !== "" && (force || origin !== this.lastOrigin)) this.permissions.sendState(origin);
    this.lastOrigin = origin;
  }
}
