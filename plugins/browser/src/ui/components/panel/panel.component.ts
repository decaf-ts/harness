/**
 * @module harness-browser/ui/components/panel/panel.component
 * @description Live browser panel (`ngx-decaf-harness-browser-panel`): tabs, toolbar, address pill,
 * free-size presets, screencast canvas, overlays and the site-permissions modal.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import {
  BROWSER_BACKEND_UNAVAILABLE_CODE,
  BROWSER_CHROME_STATUS_PATH,
  BROWSER_DEVICE_PRESETS,
  BROWSER_DEVICE_PRESET_NAMES,
  BROWSER_UNAUTHORIZED_CODE,
  BROWSER_ZOOM_CHOICES,
  type BrowserDevicePreset,
  type BrowserZoomChoice,
} from "../../../shared/constants.js";
import { BROWSER_PERMISSIONS } from "../../../shared/permissions.js";
import type { BrowserPermissionSetting } from "../../../shared/permissions.js";
import type {
  BrowserClientCommand,
  BrowserServerEvent,
  BrowserViewerStatus,
  IBrowserAuthEvent,
  IBrowserDialogEvent,
  IBrowserHostSettings,
  IBrowserInstallEvent,
  IBrowserNoChromeInfo,
  IBrowserPermAskEvent,
  IBrowserPermRowState,
  IBrowserPermStateEvent,
  IBrowserSelectEvent,
  IBrowserSelectionItem,
  IBrowserStateEvent,
  IBrowserTab,
} from "../../../shared/protocol.js";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import type { IBrowserFeed, IBrowserFeedHandlers } from "../../transport/feed.js";
import { authorization, closeCodeForHttpStatus, createHttpBrowserFeed } from "../../transport/feed.js";
import { DcfHarnessBrowserChromeInstallComponent } from "../chrome-install/chrome-install.component.js";
import { normalizeBrowserUrl } from "../../helpers/client-url-policy.js";
import { devFixtureAllowed } from "../../helpers/dev-fixture.js";
import { decodeFrameEvent, createFrameDrawer } from "../../helpers/frame-codec.js";
import {
  addressValue,
  buttonOf,
  canvasToPage,
  createImeTracker,
  createResizeFollower,
  measure,
  modsOf,
  showTabStrip,
  tabLabel,
  zoomFactor,
} from "../../helpers/input-mapping.js";
import { closePlan } from "../../helpers/reconnect-plan.js";
import { accumulatePicks, inspectReferenceText, pickRows, withoutPick } from "../../helpers/inspect-picks.js";
import type { IBrowserPickList } from "../../helpers/inspect-picks.js";
import { BROWSER_PICK_CHAT } from "../../transport/pick-chat.js";
import { BROWSER_SETTINGS_CLIENT } from "../../transport/settings-client.js";
import type { IBrowserPanelTheme } from "./theme.js";
import { browserPanelTheme } from "./theme.js";

interface IFrameBitmap {
  readonly width: number;
  readonly height: number;
  close?: () => void;
}

interface IDeviceState {
  readonly on: boolean;
  readonly preset: BrowserDevicePreset;
  readonly w: number;
  readonly h: number;
}

interface IPermPick {
  readonly setting: BrowserPermissionSetting;
  readonly seq: number;
}

interface IFeedConfig {
  readonly provided: IBrowserFeed | undefined;
  readonly sessionId: string | undefined;
  readonly devFixture: boolean;
  readonly initial: string | undefined;
  readonly baseUrl: string;
  readonly token: string | undefined;
  readonly viewId: string;
}

/**
 * @description Live browser panel for the shell right sidebar.
 * @summary Renders the server screencast browser view: tab strip, toolbar, address pill with site
 * permissions, free-size preview bar, canvas with pointer/wheel/key/paste/IME input, dialogs,
 * auth, select and permission overlays, and the 13-row site permissions modal. The component
 * takes its classes from the map in `theme.ts`.
 * A backend-less dev fixture (`?browserFixture=1` or the `devFixture` input) is opt-in only and
 * never the default behaviour. The view is identified by its view id alone; `sessionId` is an
 * optional association passed to the backend when a session is open. With no feed source or a
 * missing backend route, or with a token the server refuses, the panel renders a translated
 * blocked notice (`unavailable` or `unauthorized`) instead of an idle canvas.
 * @class BrowserPanelComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-browser-panel",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfHarnessBrowserChromeInstallComponent,
  ],
  templateUrl: "./panel.component.html",
  styleUrl: "./panel.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserPanelComponent implements IDecafComponent {
  /** Theme class slots of the panel. */
  readonly theme: IBrowserPanelTheme = browserPanelTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly settingsClient = inject(BROWSER_SETTINGS_CLIENT);
  private readonly pickChat = inject(BROWSER_PICK_CHAT, { optional: true });
  private readonly updates = inject(HARNESS_UPDATES);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-browser-panel-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Optional session id associated with the browser view (agent-driven browser binding). */
  readonly sessionId = input<string | undefined>(undefined);
  /**
   * View id of this panel instance. It is unique by default: two panels with the same id would
   * share one page, and only the last one would receive its frames.
   */
  readonly viewId = input<string>(`view-${generateRandomValue()}`);
  /** Optional starting URL. */
  readonly initialUrl = input<string | undefined>(undefined);
  /** Comma-separated loopback allowlist passed to the URL policy. */
  readonly allowedLoopback = input("");
  /** Explicit opt-in to the dev-only fake feed (also `?browserFixture=1`). */
  readonly devFixture = input(false);
  /** Explicit feed injection, primarily for specs and embedding. */
  readonly feed = input<IBrowserFeed | undefined>(undefined);
  /** Base URL of the harness server for the HTTP/SSE feed. */
  readonly apiBaseUrl = input("");
  /** Optional bearer token for the HTTP/SSE feed. */
  readonly apiToken = input<string | undefined>(undefined);

  /** Emits an inspected page element picked from the page. */
  readonly inspectPickEvent = output<IBrowserSelectionItem>();

  private readonly canvasRef =
    viewChild<ElementRef<HTMLCanvasElement>>("canvas");
  private readonly stageRef = viewChild<ElementRef<HTMLElement>>("stage");
  private readonly rootRef = viewChild<ElementRef<HTMLElement>>("root");
  private readonly permButtonRef = viewChild("permButton", {
    read: ElementRef,
  });

  /** Viewer stream status. */
  protected readonly status = signal<BrowserViewerStatus>("connecting");
  /** Current page URL. */
  protected readonly url = signal<string | undefined>(undefined);
  /** Address-bar text. */
  protected readonly input = signal("");
  /** Transient panel message (URL refusal, launch failure). */
  protected readonly message = signal<string | null>(null);
  /** Reason reported when no Chrome is available. */
  protected readonly noChromeReason = signal("");
  /** Reason reported when the connection was lost, for example a Node that takes no WebSocket. */
  protected readonly lostReason = signal("");
  /** Last state of the in-app install, kept until a page shows. */
  protected readonly installEvent = signal<IBrowserInstallEvent>({ t: "install", state: "idle" });
  /** What the server says about the missing browser; absent from older servers. */
  protected readonly noChrome = signal<IBrowserNoChromeInfo | null>(null);
  /** Back/forward availability from the last state event. */
  protected readonly nav = signal({ canBack: false, canForward: false });
  /** Tabs reported by the server. */
  protected readonly tabs = signal<readonly IBrowserTab[]>([]);
  /** Whether the agent is driving the browser. */
  protected readonly agentBusy = signal(false);
  /** Whether inspect mode is on. */
  protected readonly inspect = signal(false);
  /** Free-size device preview state. */
  protected readonly device = signal<IDeviceState>({
    on: false,
    preset: "custom",
    w: 1280,
    h: 800,
  });
  /** Zoom choice of the preview bar. */
  protected readonly zoom = signal<BrowserZoomChoice>("fit");
  /** Current page frame size. */
  protected readonly page = signal({ w: 0, h: 0 });
  /** Stage measured size. */
  protected readonly stageSize = signal({ w: 0, h: 0 });
  /** More menu open state. */
  protected readonly menuOpen = signal(false);
  /** Headless setting and display of the host, read when the menu opens. */
  protected readonly hostSettings = signal<IBrowserHostSettings | undefined>(undefined);
  /** DOM ids that tie each menu to its trigger. */
  protected readonly menuId = `dcf-browser-menu-${generateRandomValue()}`;
  protected readonly permMenuId = `dcf-browser-perm-menu-${generateRandomValue()}`;
  /** Permissions dropdown open state. */
  protected readonly permOpen = signal(false);
  /** Rows of the more-options menu. */
  protected readonly moreMenuItems = computed<readonly IHarnessMenuItem[]>(() => {
    const items: IHarnessMenuItem[] = [];
    const host = this.hostSettings();
    if (host) {
      items.push({
        id: "window",
        label: host.display
          ? "browser.showWindow"
          : `${this.translate.instant("browser.showWindow")} - ${this.translate.instant("browser.noDisplay")}`,
        literal: !host.display,
        checked: !host.headless,
        disabled: !host.display,
      });
    }
    items.push({ id: "fullscreen", label: "browser.fullscreen" });
    return items;
  });
  /** JS dialog overlay state. */
  protected readonly dialog = signal<IBrowserDialogEvent | null>(null);
  /** Dialog prompt text. */
  protected readonly dialogText = signal("");
  /** HTTP auth overlay state. */
  protected readonly auth = signal<IBrowserAuthEvent | null>(null);
  /** Auth form values. */
  protected readonly credentials = signal({ username: "", password: "" });
  /** Native select popup overlay state. */
  protected readonly popup = signal<IBrowserSelectEvent | null>(null);
  /** CSS cursor reported by the page. */
  protected readonly cursor = signal("default");
  /** Latest permission state and its sequence. */
  protected readonly permState = signal<{
    msg: IBrowserPermStateEvent;
    seq: number;
  } | null>(null);
  /** Permissions modal open state. */
  protected readonly permModal = signal(false);
  /** Pending permission ask card. */
  protected readonly permAsk = signal<IBrowserPermAskEvent | null>(null);
  /** Picks made in the permissions modal, keyed by row id. */
  protected readonly permPicks = signal<{
    origin: string;
    picks: Record<string, IPermPick>;
  }>({
    origin: "",
    picks: {},
  });

  /** Whether the message says that the server has no room for this view. */
  private activeFeed: IBrowserFeed | undefined;
  /** True while the panel has no size: it holds no stream then. A panel starts unmeasured. */
  private suspended = typeof ResizeObserver !== "undefined";
  /** Session of the feed being shown. */
  private shownSession: string | undefined;
  private feedGeneration = 0;
  private feedFactory: (() => Promise<IBrowserFeed | undefined>) | undefined;
  private opened = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;
  private readonly pressed = new Map<number, { x: number; y: number }>();
  private readonly ime = createImeTracker((message: string) => {
    try {
      this.sendCommand(JSON.parse(message) as BrowserClientCommand);
    } catch {
      // The tracker only emits the command it built itself.
    }
  });
  private stageSizeValue = { w: 0, h: 0 };
  private readonly frameDrawer = createFrameDrawer<IFrameBitmap>(
    async (jpeg: Uint8Array): Promise<IFrameBitmap> => {
      if (typeof createImageBitmap !== "function")
        throw new Error("createImageBitmap unavailable");
      return await createImageBitmap(
        new Blob([jpeg as BlobPart], { type: "image/jpeg" })
      );
    },
    (bitmap: IFrameBitmap): void => {
      const canvas = this.canvasRef()?.nativeElement;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
      }
      context.drawImage(bitmap as unknown as CanvasImageSource, 0, 0);
    }
  );

  /** Root class joining theme root and caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );
  /** Canvas classes: layout variant, zoom and page cursor mapped to classes. */
  protected readonly canvasClass = computed(() => {
    const cursor =
      this.theme.cursor[this.cursor()] ?? this.theme.cursor["default"];
    const base = this.scaled()
      ? this.zoom() === "fit"
        ? this.theme.canvasDeviceFit
        : `${this.theme.canvasDevice} ${this.theme.canvasZoom[this.zoom()]}`
      : this.theme.canvas;
    return `${base} ${cursor}`.trim();
  });
  /** Whether the address pill is pageless. */
  protected readonly pageless = computed(() => addressValue(this.url()) === "");
  /** Current page origin, or undefined for blank/pageless views. */
  protected readonly currentOrigin = computed<string | undefined>(() => {
    const value = this.url();
    if (value === undefined || value === "") return undefined;
    try {
      const origin = new URL(value).origin;
      return origin === "null" ? undefined : origin;
    } catch {
      return undefined;
    }
  });
  /** Whether the permissions button shows its decisions dot. */
  protected readonly permDot = computed(() => {
    const origin = this.currentOrigin();
    const state = this.permState();
    if (origin === undefined || state === null || state.msg.origin !== origin)
      return false;
    return state.msg.items.some((item) => item.setting !== "prompt");
  });
  /** Translated accessible label of the permissions button. */
  protected readonly permButtonLabel = computed(() => {
    const base = this.translate.instant("browser.sitePermissions");
    return this.permDot()
      ? `${base} (${this.translate.instant("browser.perm.setSuffix")})`
      : base;
  });
  /** Scroll-lock text of the free-size preview. */
  protected readonly scaled = computed(
    () => this.device().on && this.page().w > 0
  );
  /** CSS scale of the preview frame. */
  protected readonly factor = computed(() =>
    zoomFactor(this.zoom(), this.page(), {
      w: this.stageSize().w,
      h: this.stageSize().h,
    })
  );
  /** Whether the stream is in a blocked notice state. */
  protected readonly blocked = computed(() => {
    const current = this.status();
    return (
      current === "no-chrome" ||
      current === "launch-failed" ||
      current === "gone" ||
      current === "lost" ||
      current === "unavailable" ||
      current === "unauthorized"
    );
  });
  /** Translated title of the blocked notice. */
  protected readonly noticeTitle = computed(() => {
    switch (this.status()) {
      case "no-chrome":
        return this.translate.instant("browser.screencastNoChrome");
      case "gone":
        return this.translate.instant("browser.screencastClosed");
      case "lost":
        return this.translate.instant("browser.connectionLost");
      case "unavailable":
        return this.translate.instant("browser.backendUnavailable");
      case "unauthorized":
        return this.translate.instant("browser.unauthorized");
      default:
        return this.translate.instant("browser.screencastLaunchFailed");
    }
  });
  /** Translation parameters of the pending permission ask. */
  protected readonly permAskText = computed(() => {
    const ask = this.permAsk();
    if (ask === null) return "";
    const key = this.permLabelKey(ask.permission);
    const permission =
      key === undefined ? ask.permission : this.translate.instant(key);
    return this.translate.instant("browser.perm.askWants", {
      origin: ask.origin,
      permission,
    });
  });
  /** Current permission state only when it belongs to the page origin. */
  protected readonly currentPermState = computed<IBrowserPermStateEvent | null>(
    () => {
      const state = this.permState()?.msg;
      const origin = this.currentOrigin();
      if (!state || origin === undefined || state.origin !== origin)
        return null;
      return state;
    }
  );
  /** Title of the permissions modal. */
  protected readonly permModalTitle = computed(
    () =>
      this.currentPermState()?.origin ??
      this.translate.instant("browser.sitePermissions")
  );
  /** ID of the row whose pick the latest server state disagreed with. */
  protected readonly failedPermId = computed<string | null>(() => {
    const state = this.permState();
    if (state === null) return null;
    const picks = this.permPicks();
    if (picks.origin !== state.msg.origin) return null;
    for (const [id, pick] of Object.entries(picks.picks)) {
      if (pick.seq < state.seq) {
        const row = state.msg.items.find((item) => item.id === id);
        if (row && row.setting !== pick.setting) return id;
      }
    }
    return null;
  });

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    effect((onCleanup) => {
      const canvas = this.canvasRef()?.nativeElement;
      if (!canvas) return;
      const listener = (event: WheelEvent): void => this.handleWheel(event);
      canvas.addEventListener("wheel", listener, { passive: false });
      onCleanup(() => canvas.removeEventListener("wheel", listener));
    });
    effect((onCleanup) => {
      const stage = this.stageRef()?.nativeElement;
      if (!stage || typeof ResizeObserver === "undefined") return;
      const follower = createResizeFollower(
        () => {
          if (this.opened) this.sendCommand({ t: "live", on: false });
        },
        () => {
          if (!this.opened) return;
          this.sendResize();
          this.sendCommand({ t: "live", on: true });
        }
      );
      const observer = new ResizeObserver(() => {
        const rect = stage.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          follower.cancel();
          if (!this.suspended) this.suspend();
          return;
        }
        if (this.suspended) this.handleRetry();
        this.stageSizeValue = { w: rect.width, h: rect.height };
        this.stageSize.set(this.stageSizeValue);
        follower.changed();
      });
      observer.observe(stage);
      const rect = stage.getBoundingClientRect();
      this.stageSizeValue = { w: rect.width, h: rect.height };
      this.stageSize.set(this.stageSizeValue);
      onCleanup(() => {
        observer.disconnect();
        follower.cancel();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.clearRetry();
      this.feedGeneration += 1;
      this.closeActiveFeed();
    });
    effect(() => {
      const config: IFeedConfig = {
        provided: this.feed(),
        sessionId: this.sessionId(),
        devFixture: this.devFixture(),
        initial: this.initialUrl(),
        baseUrl: this.apiBaseUrl(),
        token: this.apiToken(),
        viewId: this.viewId(),
      };
      untracked(() => this.restartFeed(config));
    });
  }

  /**
   * @description What brings this tab back at the same address after it was closed.
   * @returns {{ initialUrl: string } | undefined} nothing while no page was opened.
   */
  reopenData(): { initialUrl: string } | undefined {
    const url = this.url();
    return url ? { initialUrl: url } : undefined;
  }

  /**
   * @description Handles Escape: closes the permissions modal, restoring focus. The menus close
   * themselves.
   * @param {Event} event - keydown event.
   * @returns {void}
   */
  protected handleEscape(event: Event): void {
    if (!this.permModal()) return;
    event.preventDefault();
    this.closePermissionsModal();
  }

  /**
   * Lets the stream of a hidden panel go: a browser holds few connections per server over HTTP/1.1,
   * and every session keeps its panel mounted. The session's browser stays.
   */
  private suspend(): void {
    this.suspended = true;
    this.clearRetry();
    this.closeActiveFeed();
    this.opened = false;
  }

  private restartFeed(config: IFeedConfig): void {
    const generation = ++this.feedGeneration;
    this.clearRetry();
    this.closeActiveFeed();
    this.opened = false;
    this.attempt = 0;
    // Another session has another browser. One that just got its id keeps the address typed before.
    if (this.shownSession !== undefined && this.shownSession !== config.sessionId) this.forgetPage();
    this.shownSession = config.sessionId;
    if (config.initial !== undefined) {
      this.url.set(config.initial);
      this.input.set(addressValue(config.initial));
    }
    this.feedFactory = () => this.resolveFeed(config);
    this.status.set("connecting");
    this.lostReason.set("");
    // A hidden panel opens its stream when it is shown.
    if (!this.suspended) void this.startFeed(generation);
  }

  /** Drops what the panel shows of a page. */
  private forgetPage(): void {
    this.url.set(undefined);
    this.input.set("");
    this.nav.set({ canBack: false, canForward: false });
    this.tabs.set([]);
    this.page.set({ w: 0, h: 0 });
    this.message.set(null);
    this.permState.set(null);
    this.dialog.set(null);
    this.auth.set(null);
    this.popup.set(null);
    this.permAsk.set(null);
    this.permOpen.set(false);
    this.permModal.set(false);
    this.agentBusy.set(false);
    this.inspect.set(false);
    const canvas = this.canvasRef()?.nativeElement;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  }

  private async resolveFeed(
    config: IFeedConfig
  ): Promise<IBrowserFeed | undefined> {
    if (config.provided) return config.provided;
    // Angular's isDevMode() is `typeof ngDevMode === "undefined" || !!ngDevMode`; keeping the
    // check inline lets production builds (ngDevMode=false) drop the dynamic import and its chunk.
    if (
      (typeof ngDevMode === "undefined" || !!ngDevMode) &&
      devFixtureAllowed(true, config.devFixture)
    ) {
      const module = await import("../../dev-fake-feed.js");
      return module.createDevFakeFeed();
    }
    return createHttpBrowserFeed({
      baseUrl: config.baseUrl,
      ...(config.sessionId ? { sessionId: config.sessionId } : {}),
      viewId: config.viewId,
      token: config.token,
      updates: this.updates,
    });
  }

  private async startFeed(generation: number): Promise<void> {
    const feed = await this.feedFactory?.();
    if (this.destroyed || generation !== this.feedGeneration) {
      feed?.close();
      return;
    }
    if (!feed) {
      this.status.set("unavailable");
      return;
    }
    this.activeFeed = feed;
    this.connectFeed(feed);
  }

  private async retryFeed(generation: number): Promise<void> {
    this.retryTimer = undefined;
    if (this.destroyed || generation !== this.feedGeneration) return;
    this.status.set("connecting");
    const feed = await this.feedFactory?.();
    if (this.destroyed || generation !== this.feedGeneration) {
      feed?.close();
      return;
    }
    if (!feed) {
      this.status.set("unavailable");
      return;
    }
    this.activeFeed = feed;
    this.connectFeed(feed);
  }

  private closeActiveFeed(): void {
    const current = this.activeFeed;
    this.activeFeed = undefined;
    current?.close();
  }

  private connectFeed(feed: IBrowserFeed): void {
    const handlers: IBrowserFeedHandlers = {
      onOpen: (): void => {
        this.status.set("live");
        this.sendOpen();
      },
      onEvent: (event: BrowserServerEvent): void => {
        if (this.activeFeed !== feed) return;
        this.handleEvent(event);
      },
      onClose: (code: number, reason?: string): void =>
        this.handleFeedClose(feed, code, reason),
    };
    feed.open(handlers);
  }

  private handleFeedClose(
    feed: IBrowserFeed,
    code: number,
    reason?: string
  ): void {
    if (this.destroyed || this.activeFeed !== feed) return;
    this.closeActiveFeed();
    this.opened = false;
    this.dialog.set(null);
    this.auth.set(null);
    this.popup.set(null);
    this.agentBusy.set(false);
    this.inspect.set(false);
    this.permAsk.set(null);
    this.permOpen.set(false);
    this.permModal.set(false);
    const plan = closePlan(code, this.attempt);
    if (plan.kind === "retry") {
      this.attempt += 1;
      this.status.set("reconnecting");
      this.clearRetry();
      const generation = this.feedGeneration;
      this.retryTimer = setTimeout(() => {
        void this.retryFeed(generation);
      }, plan.delayMs);
      return;
    }
    if (plan.kind === "lost") {
      this.status.set("lost");
      this.lostReason.set("");
      void this.readLostReason(this.feedGeneration);
      return;
    }
    if (plan.notice === "gone") {
      this.status.set("gone");
      return;
    }
    if (plan.notice === "no-chrome") {
      this.noChromeReason.set(reason ?? "");
      this.status.set("no-chrome");
      return;
    }
    if (plan.notice === "unavailable" || plan.notice === "unauthorized") {
      this.status.set(plan.notice);
      return;
    }
    if (plan.notice === "failed") {
      this.status.update((current) =>
        current === "no-chrome" ? current : "launch-failed"
      );
    }
  }

  /**
   * Asks the server why the connection is lost, and shows its reason: a Node that takes no
   * WebSocket says so with the range that works, in the place of the generic lost notice; a
   * refused token and a missing backend route show their notices.
   */
  private async readLostReason(generation: number): Promise<void> {
    try {
      const base = (this.apiBaseUrl() ?? "").replace(/\/$/u, "");
      const response = await fetch(`${base}${BROWSER_CHROME_STATUS_PATH}`, {
        headers: authorization(this.apiToken()),
      });
      if (this.destroyed || generation !== this.feedGeneration || this.status() !== "lost") return;
      if (!response.ok) {
        const mapped = closeCodeForHttpStatus(response.status);
        if (mapped === BROWSER_UNAUTHORIZED_CODE) this.status.set("unauthorized");
        else if (mapped === BROWSER_BACKEND_UNAVAILABLE_CODE) this.status.set("unavailable");
        return;
      }
      const body = (await response.json()) as { cause?: unknown };
      if (this.destroyed || generation !== this.feedGeneration || this.status() !== "lost") return;
      if (typeof body.cause === "string" && body.cause.length > 0) this.lostReason.set(body.cause);
    } catch {
      // Without the status route the lost notice stays as it was.
    }
  }

  private handleEvent(event: BrowserServerEvent): void {
    if (this.destroyed) return;
    this.attempt = 0;
    switch (event.t) {
      case "state":
        this.applyState(event);
        break;
      case "tabs":
        this.tabs.set(event.tabs);
        break;
      case "agent":
        this.agentBusy.set(event.busy === true);
        break;
      case "frame": {
        const frame = decodeFrameEvent(event);
        if (!frame) break;
        const current = this.page();
        if (current.w !== frame.w || current.h !== frame.h)
          this.page.set({ w: frame.w, h: frame.h });
        void this.frameDrawer(frame.jpeg);
        break;
      }
      case "dialog":
        this.dialogText.set(event.defaultPrompt ?? "");
        this.dialog.set(event);
        break;
      case "auth":
        this.credentials.set({ username: "", password: "" });
        this.auth.set(event);
        break;
      case "auth-end":
        this.auth.set(null);
        break;
      case "select":
        this.popup.set(event);
        break;
      case "cursor":
        this.cursor.set(event.cursor || "default");
        break;
      case "inspect":
        this.inspect.set(event.on === true);
        break;
      case "inspect-pick":
        this.inspectPickEvent.emit(event.item);
        this.addPick(event.item);
        break;
      case "perm-state":
        this.permState.update((current) => ({
          msg: event,
          seq: (current?.seq ?? 0) + 1,
        }));
        if (this.permPicks().origin !== event.origin)
          this.permPicks.set({ origin: event.origin, picks: {} });
        break;
      case "perm-ask":
        this.permAsk.set(event);
        break;
      case "perm-ask-end":
        this.permAsk.update((current) =>
          current !== null && current.id === event.id ? null : current
        );
        break;
      case "error":
        if (event.code === "no-chrome") {
          this.noChrome.set(event.noChrome ?? null);
          this.status.set("no-chrome");
        } else if (event.code === "launch-failed")
          this.status.set("launch-failed");
        else if (event.code === "url-blocked") {
          this.message.set(
            this.translate.instant(this.blockedUrlKey(event.message))
          );
        }
        break;
      default:
        break;
    }
  }

  private blockedUrlKey(reason: string | undefined): string {
    switch (reason) {
      case "harness":
        return "browser.blockedHarness";
      case "loopback":
      case "link-local":
      case "dns":
        return "browser.blockedLoopback";
      default:
        return "browser.blockedScheme";
    }
  }

  private applyState(state: IBrowserStateEvent): void {
    this.installEvent.set({ t: "install", state: "idle" });
    this.url.set(state.url);
    this.input.set(addressValue(state.url));
    this.nav.set({ canBack: state.canBack, canForward: state.canForward });
  }

  private clearRetry(): void {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  private sendCommand(command: BrowserClientCommand): void {
    this.activeFeed?.send(command);
  }

  private sendOpen(): void {
    const target = this.url() ?? "";
    const rect = this.stageRef()?.nativeElement.getBoundingClientRect() ?? {
      width: 1280,
      height: 800,
    };
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio;
    this.sendCommand({
      t: "open",
      url: target,
      ...measure(rect, dpr),
      allowedLoopback: this.allowedLoopback(),
    });
    this.opened = true;
    if (this.device().on) this.sendResize();
  }

  private sendResize(): void {
    const stage = this.stageRef()?.nativeElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio;
    const panel = measure(rect, dpr);
    const current = this.device();
    this.sendCommand(
      current.on
        ? {
            t: "resize",
            w: current.w,
            h: current.h,
            dpr: panel.dpr,
            fixed: true,
          }
        : { t: "resize", w: panel.w, h: panel.h, dpr: panel.dpr, fixed: false }
    );
  }

  private navigateTo(raw: string): void {
    const origin =
      typeof window === "undefined"
        ? "http://localhost"
        : window.location.origin;
    const result = normalizeBrowserUrl(raw, origin, this.allowedLoopback());
    if (result.kind !== "ok") {
      const key =
        result.kind === "invalid"
          ? "browser.invalid"
          : this.blockedUrlKey(result.reason);
      this.message.set(this.translate.instant(key));
      return;
    }
    this.message.set(null);
    this.url.set(result.url);
    this.input.set(addressValue(result.url));
    if (!this.activeFeed) {
      this.message.set(this.translate.instant("browser.backendUnavailable"));
      return;
    }
    if (this.opened) this.sendCommand({ t: "nav", url: result.url });
    else this.sendOpen();
  }

  /** Navigates to the address-bar value. */
  protected handleNavigate(): void {
    this.navigateTo(this.input());
  }

  /** Updates the address-bar text. */
  protected handleAddressInput(event: Event): void {
    this.input.set((event.target as HTMLInputElement).value);
  }

  /** Back button. */
  protected handleBack(): void {
    this.sendCommand({ t: "back" });
  }

  /** Forward button. */
  protected handleForward(): void {
    this.sendCommand({ t: "forward" });
  }

  /** Reload button. */
  protected handleReload(): void {
    this.sendCommand({ t: "reload" });
  }

  /** Adds a picked element to the chip of the conversation's composer. */
  private addPick(item: IBrowserSelectionItem): void {
    const chat = this.pickChat;
    if (!chat) {
      this.message.set(this.translate.instant("browser.inspectNoConversation"));
      return;
    }
    const sessionId = this.sessionId() ?? "";
    const current = chat.readReference(sessionId)?.data as IBrowserPickList | undefined;
    const next = accumulatePicks(current, this.url() ?? "", item);
    if (next.full) {
      this.message.set(this.translate.instant("browser.inspectFull"));
      return;
    }
    this.message.set(null);
    if (next.items !== current?.items) this.writePicks(sessionId, { url: next.url, items: next.items });
  }

  /** Writes the chip of one conversation, or removes it when `list` is `null`. */
  private writePicks(sessionId: string, list: IBrowserPickList | null): void {
    const chat = this.pickChat;
    if (!chat) return;
    if (!list) {
      chat.writeReference(sessionId, null);
      return;
    }
    const count = list.items.length;
    chat.writeReference(sessionId, {
      label: this.translate.instant(count === 1 ? "browser.inspectOne" : "browser.inspectMany", { n: count }),
      text: inspectReferenceText(list),
      rows: pickRows(list),
      data: list,
      removeRow: (index: number): void => {
        const held = chat.readReference(sessionId)?.data as IBrowserPickList | undefined;
        if (held) this.writePicks(sessionId, withoutPick(held, index));
      },
    });
  }

  /** New tab button. */
  protected handleTabNew(): void {
    this.sendCommand({ t: "tab-new" });
  }

  /** Selects a tab. */
  protected handleTabSelect(id: string): void {
    this.sendCommand({ t: "tab-select", id });
  }

  /** Closes a tab. */
  protected handleTabClose(id: string): void {
    this.sendCommand({ t: "tab-close", id });
  }

  /** Toggles the site-permissions dropdown. */
  protected handleTogglePermMenu(): void {
    this.permOpen.update((open) => !open);
  }

  /** Handles a site-permissions dropdown item. */
  protected handlePermMenuSelect(id: string): void {
    this.permOpen.set(false);
    if (id !== "site-permissions") return;
    this.focusButton(this.permButtonRef());
    this.permModal.set(true);
    this.sendCommand({ t: "perm-list" });
  }

  /** Closes the permissions modal and restores focus. */
  protected closePermissionsModal(): void {
    this.permModal.set(false);
    this.focusButton(this.permButtonRef());
  }

  /** Toggles the more-options menu. */
  protected handleToggleMoreMenu(): void {
    this.menuOpen.update((open) => !open);
    if (this.menuOpen()) void this.readHostSettings();
  }

  /** Reads the host settings; a reply that arrives after the menu closed still describes the host. */
  private async readHostSettings(): Promise<void> {
    this.hostSettings.set(await this.settingsClient.read(this.settingsRequest()));
  }

  /** Server address and token of the settings calls. */
  private settingsRequest(): { baseUrl: string; token: string | undefined } {
    return { baseUrl: this.apiBaseUrl(), token: this.apiToken() };
  }

  /** Handles a more-options menu item. */
  protected handleMoreMenu(id: string): void {
    const host = this.hostSettings();
    if (id === "window" && host?.display) {
      this.hostSettings.set({ ...host, headless: !host.headless });
      void this.settingsClient.writeHeadless(!host.headless, this.settingsRequest());
      return;
    }
    if (id === "fullscreen") {
      const element = this.rootRef()?.nativeElement as
        (HTMLElement & { requestFullscreen?: () => Promise<void> }) | undefined;
      void element?.requestFullscreen?.();
    }
  }

  /** Toggles the free-size device preview. */
  protected handleToggleFreeSize(): void {
    const next = { ...this.device(), on: !this.device().on };
    this.device.set(next);
    if (this.opened) this.sendResize();
  }

  /** Toggles inspection mode. */
  protected handleToggleInspect(): void {
    const next = !this.inspect();
    this.inspect.set(next);
    this.sendCommand({ t: "inspect", on: next });
  }

  /** Changes the device preset. */
  protected handlePresetChange(event: Event): void {
    const preset = (event.target as HTMLSelectElement)
      .value as BrowserDevicePreset;
    const size = { ...this.device() };
    const presetSize = BROWSER_DEVICE_PRESET_NAMES.includes(preset)
      ? this.presetSize(preset)
      : undefined;
    this.device.set({
      ...size,
      preset,
      ...(presetSize ? { w: presetSize.w, h: presetSize.h } : {}),
    });
    if (this.opened) this.sendResize();
  }

  private presetSize(
    preset: BrowserDevicePreset
  ): { w: number; h: number } | undefined {
    const size = BROWSER_DEVICE_PRESETS[preset];
    return size ? { w: size.w, h: size.h } : undefined;
  }

  /** Updates the free-size width. */
  protected handleDeviceWidth(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.device.set({
      ...this.device(),
      preset: "custom",
      w: value || this.device().w,
    });
    if (this.opened) this.sendResize();
  }

  /** Updates the free-size height. */
  protected handleDeviceHeight(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.device.set({
      ...this.device(),
      preset: "custom",
      h: value || this.device().h,
    });
    if (this.opened) this.sendResize();
  }

  /** Changes the preview zoom. */
  protected handleZoomChange(event: Event): void {
    const value = (event.target as HTMLSelectElement)
      .value as BrowserZoomChoice;
    if (BROWSER_ZOOM_CHOICES.includes(value)) this.zoom.set(value);
  }

  /** Opens the stream again: after it was lost, or once the server has a browser. */
  protected handleRetry(): void {
    this.suspended = false;
    this.clearRetry();
    this.closeActiveFeed();
    this.attempt = 0;
    const generation = this.feedGeneration;
    void this.retryFeed(generation);
  }

  private pagePoint(event: { clientX: number; clientY: number }): {
    x: number;
    y: number;
  } {
    const canvas = this.canvasRef()?.nativeElement;
    const rect = canvas?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    };
    const size =
      this.page().w > 0 ? this.page() : { w: rect.width, h: rect.height };
    return canvasToPage(event.clientX, event.clientY, rect, size);
  }

  private sendMouse(
    kind: "move" | "down" | "up",
    event: PointerEvent | MouseEvent
  ): void {
    const point = this.pagePoint(event);
    if (kind === "down") this.pressed.set(event.button, point);
    if (kind === "up") this.pressed.delete(event.button);
    this.sendCommand({
      t: "mouse",
      k: kind,
      ...point,
      button: kind === "move" ? "none" : buttonOf(event.button),
      buttons: event.buttons,
      clicks: kind === "move" ? 0 : Math.max(1, event.detail),
      mods: modsOf(event),
    });
  }

  /** Focuses the canvas and starts a pointer press. */
  protected handlePointerDown(event: PointerEvent): void {
    const canvas = this.canvasRef()?.nativeElement;
    canvas?.focus();
    try {
      canvas?.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture is best-effort in jsdom.
    }
    this.sendMouse("down", event);
  }

  /** Sends a pointer move. */
  protected handlePointerMove(event: PointerEvent): void {
    this.sendMouse("move", event);
  }

  /** Ends a pointer press. */
  protected handlePointerUp(event: PointerEvent): void {
    this.sendMouse("up", event);
  }

  /** Prevents the context menu over the canvas. */
  protected handleContextMenu(event: Event): void {
    event.preventDefault();
  }

  /** Forwards a wheel event to the remote page. */
  protected handleWheel(event: WheelEvent): void {
    event.preventDefault();
    const point = this.pagePoint(event);
    this.sendCommand({
      t: "wheel",
      ...point,
      dx: event.deltaX,
      dy: event.deltaY,
      mods: modsOf(event),
    });
  }

  private sendKey(kind: "down" | "up", event: KeyboardEvent): void {
    if (this.ime.isComposing(event)) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v")
      return;
    event.preventDefault();
    event.stopPropagation();
    this.sendCommand({
      t: "key",
      k: kind,
      key: event.key,
      code: event.code,
      mods: modsOf(event),
    });
  }

  /** Sends a keydown. */
  protected handleKeydown(event: KeyboardEvent): void {
    this.sendKey("down", event);
  }

  /** Sends a keyup. */
  protected handleKeyup(event: KeyboardEvent): void {
    this.sendKey("up", event);
  }

  /** Sends pasted text. */
  protected handlePaste(event: ClipboardEvent): void {
    event.preventDefault();
    const text = event.clipboardData?.getData("text") ?? "";
    if (text !== "") this.sendCommand({ t: "text", text });
  }

  /** Starts IME composition tracking. */
  protected handleCompositionStart(): void {
    this.ime.start();
  }

  /** Ends IME composition and sends one text command. */
  protected handleCompositionEnd(event: CompositionEvent): void {
    this.ime.end(event.data);
    const target = event.target as HTMLElement | null;
    if (target) target.textContent = "";
  }

  /** Releases pressed buttons when the canvas blurs. */
  protected handleBlur(): void {
    for (const [button, point] of this.pressed) {
      this.sendCommand({
        t: "mouse",
        k: "up",
        ...point,
        button: buttonOf(button),
        buttons: 0,
        clicks: 1,
        mods: 0,
      });
    }
    this.pressed.clear();
  }

  /** Answers a native select popup. */
  protected handleSelectOption(value: string): void {
    this.sendCommand({ t: "select-answer", value });
    this.popup.set(null);
  }

  /** Submits a JS dialog. */
  protected handleDialogSubmit(event: Event): void {
    event.preventDefault();
    const current = this.dialog();
    if (!current) return;
    this.sendCommand({
      t: "dialog-answer",
      accept: true,
      ...(current.kind === "prompt" ? { text: this.dialogText() } : {}),
    });
    this.dialog.set(null);
  }

  /** Cancels a JS dialog. */
  protected handleDialogCancel(): void {
    this.sendCommand({ t: "dialog-answer", accept: false });
    this.dialog.set(null);
  }

  /** Updates the dialog prompt text. */
  protected handleDialogText(event: Event): void {
    this.dialogText.set((event.target as HTMLInputElement).value);
  }

  /** Submits HTTP auth credentials. */
  protected handleAuthSubmit(event: Event): void {
    event.preventDefault();
    const credentials = this.credentials();
    this.sendCommand({
      t: "auth-answer",
      username: credentials.username,
      password: credentials.password,
    });
    this.auth.set(null);
    this.credentials.set({ username: "", password: "" });
  }

  /** Cancels HTTP auth. */
  protected handleAuthCancel(): void {
    this.sendCommand({ t: "auth-cancel" });
    this.auth.set(null);
    this.credentials.set({ username: "", password: "" });
  }

  /** Updates the auth form. */
  protected handleCredentialInput(
    field: "username" | "password",
    event: Event
  ): void {
    const value = (event.target as HTMLInputElement).value;
    this.credentials.set({ ...this.credentials(), [field]: value });
  }

  /** Answers a permission ask card. */
  protected handlePermAskAnswer(allow: boolean): void {
    const ask = this.permAsk();
    if (!ask) return;
    this.sendCommand({ t: "perm-answer", id: ask.id, allow });
    this.permAsk.set(null);
  }

  /** Resets the origin's site permissions. */
  protected handlePermReset(): void {
    this.permPicks.update((current) => ({ origin: current.origin, picks: {} }));
    this.sendCommand({ t: "perm-reset" });
  }

  /** Changes one permission row. */
  protected handlePermChange(id: string, event: Event): void {
    const setting = (event.target as HTMLSelectElement)
      .value as BrowserPermissionSetting;
    const seq = this.permState()?.seq ?? 0;
    const current = this.permPicks();
    this.permPicks.set({
      origin: current.origin,
      picks: { ...current.picks, [id]: { setting, seq } },
    });
    this.sendCommand({ t: "perm-set", id, setting });
  }

  /** Translates one permission row's label. */
  protected permRowLabel(id: string): string {
    const key = this.permLabelKey(id);
    return key === undefined ? id : this.translate.instant(key);
  }

  /** Translates the failure message of a permission row. */
  protected permFailText(id: string): string {
    return this.translate.instant("browser.perm.fail", {
      permission: this.permRowLabel(id),
    });
  }

  /** Locale key of one permission row's label. */
  private permLabelKey(id: string): string | undefined {
    return BROWSER_PERMISSIONS.some((row) => row.id === id)
      ? `browser.perm.rows.${this.permKey(id)}`
      : undefined;
  }

  /** Description key of duplicate-label rows. */
  protected permDescriptionKey(id: string): string | undefined {
    return id === "midi-sysex"
      ? "browser.perm.desc.midiSysex"
      : id === "top-level-storage-access"
        ? "browser.perm.desc.topLevelStorage"
        : undefined;
  }

  /** Icon name of a permission row. */
  protected permIcon(id: string): string {
    const map: Record<string, string> = {
      "camera-microphone": "video",
      clipboard: "clipboard",
      location: "map-pin",
      notifications: "bell",
      midi: "music",
      "midi-sysex": "music",
      "idle-detection": "clock",
      "speaker-selection": "volume",
      "window-management": "app-window",
      "storage-access": "database",
      "top-level-storage-access": "database",
      "keyboard-lock": "keyboard",
      "file-system": "file",
    };
    return map[id] ?? "shield";
  }

  private permKey(id: string): string {
    return id.replace(/-([a-z])/gu, (_match, letter: string) =>
      letter.toUpperCase()
    );
  }

  /** Display label of a preset. */
  protected presetLabel(preset: BrowserDevicePreset): string {
    const keys: Record<BrowserDevicePreset, string> = {
      custom: "browser.presetCustom",
      phone: "browser.presetPhone",
      tablet: "browser.presetTablet",
      desktop: "browser.presetDesktop",
    };
    return this.translate.instant(keys[preset]);
  }

  /** Label of a tab. */
  protected tabTitle(tab: IBrowserTab): string {
    return tabLabel(tab, this.translate.instant("browser.tabNew"));
  }

  /** Whether the tab strip shows. */
  protected showTabs(): boolean {
    return showTabStrip(this.tabs().length);
  }

  /** Available zoom choices. */
  protected readonly zoomChoices = BROWSER_ZOOM_CHOICES;
  /** Available device presets. */
  protected readonly presetNames = BROWSER_DEVICE_PRESET_NAMES;
  /** Description of a permission row, or null when it has no duplicate note. */
  protected permDescription(id: string): string | null {
    const key = this.permDescriptionKey(id);
    return key === undefined ? null : this.translate.instant(key);
  }

  /** Whether a permission row is editable (supported on a secure origin). */
  protected permRowEditable(
    row: IBrowserPermRowState,
    state: IBrowserPermStateEvent
  ): boolean {
    return row.supported && !state.insecure;
  }

  private focusButton(ref: ElementRef | undefined): void {
    const host = ref?.nativeElement as HTMLElement | undefined;
    const target = host?.querySelector<HTMLElement>("button") ?? host;
    target?.focus?.();
  }
}
