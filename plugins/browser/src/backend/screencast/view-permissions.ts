/**
 * @module harness-browser/backend/screencast/view-permissions
 * @description Site permissions of one view: the rows of a page and the questions it raises.
 */
import { BROWSER_PERMISSION_TIMEOUT_MS } from "../../shared/constants.js";
import {
  BROWSER_PERMISSIONS,
  type BrowserPermissionSetting,
  type IBrowserPermissionDescriptor,
} from "../../shared/permissions.js";
import type {
  BrowserServerEvent,
  IBrowserPermAnswerCommand,
  IBrowserPermListCommand,
  IBrowserPermResetCommand,
  IBrowserPermSetCommand,
} from "../../shared/protocol.js";
import type { ICdpSession } from "../browser/driver.js";
import type { IScreencastTab } from "./view.js";
import {
  askableOf,
  deliverExpression,
  descriptorsOf,
  isInsecureOrigin,
  marksUnsupported,
  originOf,
  PERMISSION_BINDING,
  permissionOf,
  permissionScriptSource,
  PermissionStore,
} from "./permissions.js";

/** Panel commands about permissions. */
export type PermissionCommand =
  IBrowserPermListCommand | IBrowserPermSetCommand | IBrowserPermResetCommand | IBrowserPermAnswerCommand;

/** One page call held until the user decides. */
interface IHeldCall {
  readonly seq: number;
  readonly cdp: ICdpSession;
}

/** One question; calls of the same origin and row share its answer. */
interface IPermissionAsk {
  id: number;
  readonly origin: string;
  readonly row: string;
  calls: IHeldCall[];
  timer?: ReturnType<typeof setTimeout>;
}

/** What the permissions need from their view. */
export interface IPermissionViewer {
  /** Whether somebody is there to answer. */
  readonly attached: boolean;
  /** Whether the view shows the agent's browser. */
  readonly shared: boolean;
  send(event: BrowserServerEvent): void;
}

const quiet = (): undefined => undefined;

/**
 * @description Keeps the questions of one view and applies its decisions to the browser.
 * @summary One question is shown at a time. A question nobody answers within 60 s is denied and
 * nothing is stored; without a viewer a call is denied at once.
 * @param {IPermissionViewer} viewer - the view.
 * @param {Function} store - decisions of the browser the view looks at.
 * @class ViewPermissions
 */
export class ViewPermissions {
  private readonly queue: IPermissionAsk[] = [];
  private current: IPermissionAsk | undefined;
  private counter = 0;
  /** Page-script installs by tab id. */
  private readonly installs = new Map<string, { cdp: ICdpSession; remove: () => void }>();

  constructor(
    private readonly viewer: IPermissionViewer,
    private readonly store: () => PermissionStore
  ) {}

  /** Runs a panel command against the page shown. */
  async command(cdp: ICdpSession, url: string, command: PermissionCommand): Promise<void> {
    if (command.t === "perm-answer") return this.answer(cdp, command);
    const origin = originOf(url);
    if (origin === undefined) return;
    if (command.t === "perm-list") await this.probe(cdp, origin);
    if (command.t === "perm-reset") {
      this.store().clear(origin);
      for (const row of BROWSER_PERMISSIONS) await this.apply(cdp, origin, row, "prompt");
    }
    if (command.t === "perm-set") {
      const row = permissionOf(command.id);
      if (row === undefined) return;
      await this.decide(cdp, origin, row, command.setting);
    }
    this.sendState(origin);
  }

  /** Tells the viewer the setting of every row for an origin. */
  sendState(origin: string): void {
    const store = this.store();
    this.viewer.send({
      t: "perm-state",
      origin,
      shared: this.viewer.shared,
      insecure: isInsecureOrigin(origin),
      items: BROWSER_PERMISSIONS.map(({ id }) => ({
        id,
        setting: store.get(origin, id),
        supported: !store.unsupported.has(id),
      })),
    });
  }

  /** Shows the open question again, to a viewer that just arrived. */
  showCurrent(): void {
    if (this.current === undefined) this.showNext();
    else this.sendAsk(this.current);
  }

  /** Installs on a tab the page script that holds permission calls. */
  install(tab: IScreencastTab, cdp: ICdpSession): void {
    if (this.installs.has(tab.id)) return;
    const report = (payload: { name?: string; payload?: string }): void => {
      if (payload.name === PERMISSION_BINDING) this.report(tab, cdp, payload.payload);
    };
    let script: Promise<string | undefined> = Promise.resolve(undefined);
    const remove = (): void => {
      cdp.off("Runtime.bindingCalled", report);
      void script
        .then((identifier) =>
          identifier === undefined ? undefined : cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier })
        )
        .catch(quiet);
      void cdp.send("Runtime.removeBinding", { name: PERMISSION_BINDING }).catch(quiet);
    };
    this.installs.set(tab.id, { cdp, remove });
    cdp.on("Runtime.bindingCalled", report);
    void cdp.send("Runtime.enable").catch(quiet);
    void cdp.send("Runtime.addBinding", { name: PERMISSION_BINDING }).catch(quiet);
    const source = permissionScriptSource();
    script = cdp.send("Page.addScriptToEvaluateOnNewDocument", { source }).then((reply) => reply?.identifier, quiet);
    // The document already open gets it too; the script installs itself once.
    void cdp.send("Runtime.evaluate", { expression: source }).catch(quiet);
  }

  /** The view leaves a tab: the calls it holds there are denied while their session still answers. */
  leave(tab: IScreencastTab, cdp: ICdpSession): void {
    this.installs.get(tab.id)?.remove();
    this.installs.delete(tab.id);
    const left = (call: IHeldCall): boolean => call.cdp === cdp || call.cdp === tab.cdpSession;
    for (const ask of [...(this.current ? [this.current] : []), ...this.queue]) {
      for (const call of ask.calls.filter(left)) this.deliver(call, false);
      ask.calls = ask.calls.filter((call) => !left(call));
    }
    this.queue.splice(0, this.queue.length, ...this.queue.filter((ask) => ask.calls.length > 0));
    if (this.current?.calls.length === 0) this.settle(this.current, false);
  }

  /** The view ends: every held call is denied and the page scripts are removed. */
  dispose(): void {
    for (const ask of [...(this.current ? [this.current] : []), ...this.queue.splice(0)]) {
      clearTimeout(ask.timer);
      for (const call of ask.calls) this.deliver(call, false);
    }
    this.current = undefined;
    for (const { remove } of this.installs.values()) remove();
    this.installs.clear();
  }

  private async answer(cdp: ICdpSession, { id, allow }: IBrowserPermAnswerCommand): Promise<void> {
    const ask = this.current;
    if (ask === undefined || ask.id !== id) return;
    const row = permissionOf(ask.row);
    if (row !== undefined) await this.decide(cdp, ask.origin, row, allow ? "granted" : "denied");
    this.settle(ask, allow);
    this.sendState(ask.origin);
  }

  /** Stores a decision and applies it; a decision the browser refuses is taken back. */
  private async decide(
    cdp: ICdpSession,
    origin: string,
    row: IBrowserPermissionDescriptor,
    setting: BrowserPermissionSetting
  ): Promise<void> {
    const store = this.store();
    const previous = store.get(origin, row.id);
    store.set(origin, row.id, setting);
    if (await this.apply(cdp, origin, row, setting)) return;
    store.set(origin, row.id, previous);
    await this.apply(cdp, origin, row, previous);
  }

  private async apply(
    cdp: ICdpSession,
    origin: string,
    row: IBrowserPermissionDescriptor,
    setting: BrowserPermissionSetting
  ): Promise<boolean> {
    let applied = true;
    for (const permission of descriptorsOf(row.id)) {
      try {
        await cdp.send("Browser.setPermission", { permission, setting, origin });
      } catch (error) {
        applied = false;
        if (marksUnsupported(String(error))) this.store().unsupported.add(row.id);
      }
    }
    return applied;
  }

  /**
   * Finds the rows this browser does not know, once: setting an undecided row to `prompt` changes
   * nothing. Decided rows are skipped, `prompt` would overwrite them.
   */
  private async probe(cdp: ICdpSession, origin: string): Promise<void> {
    const store = this.store();
    if (store.probed) return;
    store.probed = true;
    for (const row of BROWSER_PERMISSIONS) {
      if (store.get(origin, row.id) === "prompt") await this.apply(cdp, origin, row, "prompt");
    }
  }

  /** A page called something that needs a permission. The page is not trusted: its report is checked. */
  private report(tab: IScreencastTab, cdp: ICdpSession, raw: string | undefined): void {
    let data: { api?: unknown; seq?: unknown; sysex?: unknown; name?: unknown } | null;
    try {
      data = JSON.parse(raw ?? "");
    } catch {
      return;
    }
    if (typeof data?.api !== "string" || typeof data.seq !== "number" || !Number.isInteger(data.seq)) return;
    const row = askableOf(data.api, {
      sysex: data.sysex === true,
      ...(typeof data.name === "string" ? { name: data.name } : {}),
    });
    if (row === undefined) return;
    const call = { seq: data.seq, cdp };
    const origin = originOf(tab.page.url());
    const verdict = origin === undefined ? "deny" : this.store().decide(origin, row, this.viewer.attached);
    if (origin === undefined || verdict !== "ask") {
      this.deliver(call, verdict === "allow");
      return;
    }
    const open = [this.current, ...this.queue].find((ask) => ask?.origin === origin && ask.row === row);
    if (open !== undefined) {
      open.calls.push(call);
      return;
    }
    this.queue.push({ id: 0, origin, row, calls: [call] });
    this.showNext();
  }

  private showNext(): void {
    if (this.current !== undefined || !this.viewer.attached) return;
    const next = this.queue.shift();
    if (next === undefined) return;
    this.counter += 1;
    next.id = this.counter;
    next.timer = setTimeout(() => this.settle(next, false), BROWSER_PERMISSION_TIMEOUT_MS);
    this.current = next;
    this.sendAsk(next);
  }

  private sendAsk({ id, origin, row }: IPermissionAsk): void {
    this.viewer.send({ t: "perm-ask", id, origin, permission: row });
  }

  private settle(ask: IPermissionAsk, allow: boolean): void {
    clearTimeout(ask.timer);
    if (this.current === ask) this.current = undefined;
    for (const call of ask.calls.splice(0)) this.deliver(call, allow);
    this.viewer.send({ t: "perm-ask-end", id: ask.id });
    this.showNext();
  }

  private deliver({ seq, cdp }: IHeldCall, allow: boolean): void {
    void cdp.send("Runtime.evaluate", { expression: deliverExpression(seq, allow) }).catch(quiet);
  }
}
