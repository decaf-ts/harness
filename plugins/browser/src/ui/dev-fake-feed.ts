/**
 * @module harness-browser/ui/dev-fake-feed
 * @dev-only fixture
 * @description Static fake browser feed used ONLY by specs and by the marked dev fixture
 * (`?browserFixture=1`). It is never the panel's default behaviour.
 */
import { BROWSER_PERMISSIONS } from "../shared/permissions.js";
import type { BrowserPermissionSetting } from "../shared/permissions.js";
import type {
  BrowserClientCommand,
  BrowserServerEvent,
  IBrowserPermRowState,
  IBrowserStateEvent,
  IBrowserTab,
} from "../shared/protocol.js";
import type { IBrowserFeed, IBrowserFeedHandlers } from "./browser-feed.js";

/** Marker checked by the panel so the fixture is opt-in only. */
export const BROWSER_DEV_FIXTURE_QUERY_FLAG = "browserFixture";
/** Static 320x200 JPEG frame used by the dev fixture and specs. */
export const BROWSER_DEV_FIXTURE_JPEG_BASE64 = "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";

const INITIAL_TABS: readonly IBrowserTab[] = [
  { id: "tab0", title: "Example Browser Dev Fixture", url: "https://example.test/", active: true },
  { id: "tab1", title: "Second tab", url: "https://example.test/second", active: false },
];

/**
 * @description Whether the page URL opted into the dev-only browser fixture.
 * @param {string} [search] - location search string.
 * @returns {boolean} true when `browserFixture=1` is present.
 * @function devFixtureRequested
 */
export function devFixtureRequested(search: string = typeof window === "undefined" ? "" : window.location.search): boolean {
  try {
    return new URLSearchParams(search).get(BROWSER_DEV_FIXTURE_QUERY_FLAG) === "1";
  } catch {
    return false;
  }
}

/**
 * @description Create the dev-only fake browser feed with a static frame and canned tab list.
 * @returns {IBrowserFeed} fake feed.
 * @function createDevFakeFeed
 */
export function createDevFakeFeed(): IBrowserFeed {
  let handlers: IBrowserFeedHandlers | undefined;
  let seq = 0;
  let url = "https://example.test/";
  let tabs: IBrowserTab[] = INITIAL_TABS.map((tab) => ({ ...tab }));
  let width = 320;
  let height = 200;
  const permissions = new Map<string, BrowserPermissionSetting>();

  const emit = (event: BrowserServerEvent): void => {
    handlers?.onEvent(event);
  };

  const emitState = (): void => {
    const active = tabs.find((tab) => tab.active) ?? tabs[0];
    const state: IBrowserStateEvent = {
      t: "state",
      url: active?.url ?? url,
      title: active?.title ?? "",
      loading: false,
      canBack: tabs.indexOf(active ?? tabs[0]!) > 0,
      canForward: active !== undefined && tabs.indexOf(active) < tabs.length - 1,
    };
    emit(state);
  };

  const emitTabs = (): void => {
    emit({ t: "tabs", tabs: tabs.map((tab) => ({ ...tab })) });
  };

  const emitFrame = (): void => {
    seq += 1;
    emit({ t: "frame", seq, w: width, h: height, jpeg: BROWSER_DEV_FIXTURE_JPEG_BASE64 });
  };

  const emitPermissions = (): void => {
    const items: IBrowserPermRowState[] = BROWSER_PERMISSIONS.map((row) => ({
      id: row.id,
      setting: permissions.get(row.id) ?? "prompt",
      supported: true,
    }));
    const origin = (() => {
      try {
        return new URL(url).origin;
      } catch {
        return url;
      }
    })();
    emit({ t: "perm-state", origin, shared: true, insecure: false, items });
  };

  const activate = (id: string): void => {
    const target = tabs.find((tab) => tab.id === id);
    if (!target) return;
    tabs = tabs.map((tab) => ({ ...tab, active: tab.id === id }));
    url = target.url;
  };

  return {
    open(next: IBrowserFeedHandlers): void {
      handlers = next;
      next.onOpen();
    },
    send(command: BrowserClientCommand): void {
      switch (command.t) {
        case "open":
          url = command.url || url;
          if (typeof command.w === "number" && command.w > 0) width = command.w;
          if (typeof command.h === "number" && command.h > 0) height = command.h;
          emitTabs();
          emitState();
          emitFrame();
          break;
        case "nav":
          url = command.url;
          emitState();
          emitFrame();
          break;
        case "reload":
          emitFrame();
          break;
        case "back":
        case "forward": {
          const index = tabs.findIndex((tab) => tab.active);
          const next = tabs[command.t === "back" ? index - 1 : index + 1];
          if (next) activate(next.id);
          emitTabs();
          emitState();
          emitFrame();
          break;
        }
        case "tab-select":
          activate(command.id);
          emitTabs();
          emitState();
          emitFrame();
          break;
        case "tab-new": {
          const id = `tab${tabs.length}`;
          tabs = [...tabs.map((tab) => ({ ...tab, active: false })), { id, title: "", url: "about:blank", active: true }];
          url = "about:blank";
          emitTabs();
          emitState();
          emitFrame();
          break;
        }
        case "tab-close": {
          if (tabs.length <= 1) break;
          tabs = tabs.filter((tab) => tab.id !== command.id);
          if (!tabs.some((tab) => tab.active) && tabs.length > 0) {
            tabs = tabs.map((tab, index) => ({ ...tab, active: index === 0 }));
          }
          const active = tabs.find((tab) => tab.active);
          if (active) url = active.url;
          emitTabs();
          emitState();
          emitFrame();
          break;
        }
        case "resize":
          if (command.fixed) {
            width = command.w;
            height = command.h;
          }
          emitFrame();
          break;
        case "inspect":
          emit({ t: "inspect", on: command.on });
          break;
        case "perm-list":
          emitPermissions();
          break;
        case "perm-set":
          permissions.set(command.id, command.setting);
          emitPermissions();
          break;
        case "perm-reset":
          permissions.clear();
          emitPermissions();
          break;
        case "perm-answer":
          emit({ t: "perm-ask-end", id: command.id });
          break;
        default:
          break;
      }
    },
    close(): void {
      const current = handlers;
      handlers = undefined;
      current?.onClose?.(1000);
    },
  };
}
