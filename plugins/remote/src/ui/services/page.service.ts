/**
 * @module harness-remote/ui/services/page.service
 * @description State and actions of the remote control settings page, shared by its groups.
 */
import { DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessSettingsSaveQueueService } from "@decaf-ts/harness-core/ui";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import type { RemoteState } from "../../shared/contracts";
import type { RemoteSettings } from "../../shared/models/RemoteSettings";
import { startRemoteControl } from "../helpers/start";
import {
  REMOTE_TRANSPORT,
  RemoteClientError,
  type RemoteAction,
  type RemoteActionRunner,
  type RemoteTransport,
} from "../transport/remote.transport";
import { REMOTE_CONFIRM } from "./confirm";

/** A field of the settings card. */
export type RemoteField = "access" | "way" | "tunnel" | "hostname" | "port" | "restore" | "terminal";

/** Which PIN the open question asks; chosen by the reason of the 401 answer, never by the state. */
export type RemotePinKind = "confirmation" | "entry";

const QUEUE_KEY = "remote.settings";

/** A failed save: the text of the server, under the row of the field that was changed. */
export interface RemoteRowFailure {
  readonly field: RemoteField;
  readonly reason: string;
}

/**
 * @description State of the remote control settings page
 * @summary The groups of the page are drawn apart, so what they share lives here. The first group that attaches
 * reads the server and follows its updates; when the last one leaves, everything is forgotten. Settings are saved on
 * each change through the save queue; a `401` asks the confirmation PIN and repeats the action.
 * @class DcfHarnessRemotePageService
 * @category Plugins
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessRemotePageService {
  readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);
  private readonly confirm = inject(REMOTE_CONFIRM);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly updates = (() => {
    try {
      return inject(HARNESS_UPDATES);
    } catch {
      return undefined;
    }
  })();

  private readonly current = signal<RemoteState | undefined>(undefined);
  private readonly saved = signal<Partial<RemoteSettings> | undefined>(undefined);
  private readonly draft = signal<Partial<RemoteSettings>>({});
  private readonly device = signal(false);
  private readonly failure = signal<string | undefined>(undefined);
  private readonly rowFailureState = signal<RemoteRowFailure | undefined>(undefined);
  private readonly pinOpenState = signal(false);
  private readonly pinFailure = signal<string | undefined>(undefined);
  private readonly pinKindState = signal<RemotePinKind>("confirmation");
  private readonly busyState = signal(false);
  private pending?: (pin: string) => void;
  /** The one open question before a closing change; a second ask is ignored while it is open. */
  private asking?: Promise<void>;
  private users = 0;
  private stopUpdates?: () => void;

  /** The last state read; none before the first answer or when the state is refused. */
  readonly state = this.current.asReadonly();
  /** The settings the server holds. */
  readonly settings = this.saved.asReadonly();
  /** What the fields show: the saved settings under what was typed and is not saved yet. */
  readonly form = computed<Partial<RemoteSettings> | undefined>(() => {
    const saved = this.saved();
    return saved && { ...saved, ...this.draft() };
  });
  /** True on the page of an admitted device, which may Leave. */
  readonly onDevice = this.device.asReadonly();
  /** Why the last action failed, a save excluded. */
  readonly error = this.failure.asReadonly();
  /** Why the last save failed, and of which field. */
  readonly rowFailure = this.rowFailureState.asReadonly();
  /** Whether a PIN is being asked (the confirmation PIN or the entry PIN). */
  readonly pinOpen = this.pinOpenState.asReadonly();
  /** Which PIN the open question asks. */
  readonly pinKind = this.pinKindState.asReadonly();
  /** Title text key of the open PIN question. */
  readonly pinTitleKey = computed(() =>
    this.pinKind() === "entry" ? "remote.qr.entryPinPrompt" : "remote.panel.pinPrompt"
  );
  /** Field label text key of the open PIN question. */
  readonly pinLabelKey = computed(() =>
    this.pinKind() === "entry" ? "remote.qr.entryPinLabel" : "harness.approval.pin"
  );
  /** Why the PIN that was sent did not pass. */
  readonly pinError = this.pinFailure.asReadonly();
  /** True while a request is in flight. */
  readonly busy = this.busyState.asReadonly();
  /** Whether the chosen address is the temporary Cloudflare one. */
  readonly quick = computed(() => {
    const way = this.form()?.way ?? this.state()?.way;
    const tunnel = this.form()?.tunnel ?? this.state()?.tunnel;
    return way === "cloudflare" && tunnel === "quick";
  });
  /** Whether the running way is the public Cloudflare one. */
  readonly cloudflare = computed(() => this.state()?.way === "cloudflare");

  /** Passed to the groups that have requests of their own, so that they share the one PIN question. */
  readonly run: RemoteActionRunner = (action, pin) => this.attempt(action, pin);

  /**
   * @description Join the page
   * @param {DestroyRef} destroyRef - life of the group that joins.
   * @return {void}
   * @method
   */
  attach(destroyRef: DestroyRef): void {
    if (this.users++ === 0) {
      void this.load();
      this.stopUpdates = this.updates?.observe("Remote", "all", () => void this.reload());
    }
    destroyRef.onDestroy(() => {
      if (--this.users === 0) this.reset();
    });
  }

  /** Reads the state again, without replacing what the person may be typing. */
  async reload(): Promise<void> {
    this.applyState((await Promise.allSettled([this.transport.state()]))[0]);
  }

  /** Keeps what was typed, until it is saved. */
  edit(field: RemoteField, value: unknown): void {
    this.draft.update((draft) => ({ ...draft, [field]: value }));
  }

  /**
   * @description Save one field, on change
   * @summary One request at a time; changes made meanwhile go together in the next one. A temporary address has no
   * domain, so choosing it clears the domain too. A value the server already holds is not sent.
   * @param {RemoteField} field - the field changed.
   * @param {unknown} value - its new value.
   * @return {Promise<void>} resolves once nothing is left to send.
   * @method
   */
  save(field: RemoteField, value: unknown): Promise<void> {
    const saved = this.saved();
    if (!saved) return Promise.resolve();
    if (saved[field] === value && !this.queue.busy(QUEUE_KEY)) return Promise.resolve();
    const closes = field === "way" || field === "tunnel" || field === "hostname";
    const status = this.state()?.status;
    if (closes && (status === "on" || status === "starting")) {
      if (this.asking) return this.asking;
      const asking = this.confirmChange(field, saved[field], value);
      this.asking = asking;
      return asking;
    }
    return this.enqueueSave(field, value);
  }

  /**
   * Asks before a change that closes remote control; Cancel puts the old value back in the field.
   * The question is over and cleared as soon as it is answered, so a later change asks again while
   * the confirmed save is still running.
   */
  private async confirmChange(field: RemoteField, old: unknown, value: unknown): Promise<void> {
    // The field shows the new value while the question is open, and Cancel takes it out of the draft.
    this.edit(field, value);
    let yes: boolean;
    try {
      yes = await this.confirm(
        this.text("remote.panel.changeTitle"),
        this.text("remote.panel.changeNotice")
      );
    } finally {
      this.asking = undefined;
    }
    if (!yes) {
      this.draft.update((draft) => {
        if (!(field in draft)) return draft;
        const next = { ...draft };
        delete next[field];
        return next;
      });
      return;
    }
    return this.enqueueSave(field, value);
  }

  private enqueueSave(field: RemoteField, value: unknown): Promise<void> {
    const saved = this.saved();
    if (!saved) return Promise.resolve();
    this.edit(field, value);
    const patch = {
      [field]: value,
      ...(field === "tunnel" && value === "quick" && saved.hostname ? { hostname: "" } : {}),
    } as Partial<RemoteSettings>;
    return this.queue.push(QUEUE_KEY, { field, patch }, (job) => this.send(job.field, job.patch), {
      merge: (waiting, next) => ({ field: next.field, patch: { ...waiting.patch, ...next.patch } }),
    });
  }

  /** Answers the PIN question and repeats the refused action. */
  submitPin(pin: string): void {
    if (!this.pinOpenState()) return;
    this.pending?.(pin);
  }

  /** Closes the PIN question; what was not saved goes back to the saved value. */
  cancelPin(): void {
    this.pinOpenState.set(false);
    this.pinFailure.set(undefined);
    this.pinKindState.set("confirmation");
    this.pending = undefined;
    this.draft.set({});
  }

  /** Turns remote control on; a public address is asked about first. */
  async start(): Promise<void> {
    await this.queue.settled(QUEUE_KEY);
    const way = this.settings()?.way ?? this.state()?.way ?? "tailscale";
    const tunnel = this.settings()?.tunnel ?? this.state()?.tunnel;
    const notice = this.text("remote.panel.publicNotice");
    await startRemoteControl({
      way,
      confirm: this.confirm,
      title: this.text("remote.panel.publicTitle"),
      message: way === "cloudflare" && tunnel === "quick" ? `${notice} ${this.text("remote.panel.tempNotice")}` : notice,
      run: this.run,
      start: (accepted, pin) => this.transport.start(accepted, pin),
      onState: (next) => this.current.set(next),
    });
  }

  stop(): Promise<void> {
    return this.run(async () => this.current.set(await this.transport.stop()));
  }

  /** Installs what is missing with one click. */
  install(): Promise<void> {
    return this.run(async (pin) => {
      this.current.set(pin ? await this.transport.startInstall(true, pin) : await this.transport.startInstall(true));
    });
  }

  cancelInstall(): Promise<void> {
    return this.run(async () => this.current.set(await this.transport.cancelInstall()));
  }

  /**
   * @description Starts the Tailscale login and opens the official link it prints
   * @summary The server runs `tailscale up` only on this call; the link comes back once and
   * opens in a new tab. A refusal for lack of the operator leaves the permission step to the
   * server state; when no link came at all, the page says so. The page follows the state
   * through the updates entry.
   * @return {Promise<void>} resolves once the login was asked and the link, when it came, opened.
   * @method
   */
  signIn(): Promise<void> {
    return this.run(async (pin) => {
      const result = pin ? await this.transport.signIn(pin) : await this.transport.signIn();
      if (result?.link) {
        window.open(result.link, "_blank", "noopener,noreferrer");
        return;
      }
      if (result?.refused) return;
      throw new RemoteClientError(this.text("remote.panel.signInNoLink"), 502);
    });
  }

  /** Admits a request; under Cloudflare with the code shown on the phone. */
  admit(id: string, code?: string): Promise<void> {
    return this.run(async (pin) => {
      this.current.set(
        code !== undefined
          ? await this.transport.decide(id, true, pin, code)
          : pin
            ? await this.transport.decide(id, true, pin)
            : await this.transport.decide(id, true)
      );
    });
  }

  deny(id: string): Promise<void> {
    return this.run(async () => this.current.set(await this.transport.decide(id, false)));
  }

  putOut(id: string): Promise<void> {
    return this.run(async () => this.current.set(await this.transport.revokeDevice(id)));
  }

  putOutAll(): Promise<void> {
    return this.run(async () => this.current.set(await this.transport.revokeAll()));
  }

  leave(): Promise<void> {
    return this.run(async () => {
      await this.transport.leave();
      this.current.set(undefined);
      this.device.set(false);
    });
  }

  private async load(): Promise<void> {
    const [state, settings] = await Promise.allSettled([this.transport.state(), this.transport.settings()]);
    this.applyState(state);
    if (settings.status === "fulfilled" && settings.value) this.saved.set(settings.value);
  }

  private applyState(result: PromiseSettledResult<RemoteState>): void {
    if (result.status === "fulfilled" && result.value) {
      this.current.set(result.value);
      this.device.set(result.value.device === true);
      this.failure.set(undefined);
      if (result.value.pinTurnedOff && this.pinOpenState() && this.pinKindState() === "entry") {
        this.cancelPin();
      }
      return;
    }
    if (result.status !== "rejected") return;
    if ((result.reason as { status?: number })?.status === 403) {
      this.current.set(undefined);
      this.device.set(true);
      this.failure.set(undefined);
      return;
    }
    this.failure.set(messageOf(result.reason));
  }

  private send(field: RemoteField, patch: Partial<RemoteSettings>): Promise<void> {
    return this.attempt(
      async (pin) => {
        const next = pin ? await this.transport.saveSettings(patch, pin) : await this.transport.saveSettings(patch);
        this.saved.set(next);
        // Only what was sent leaves the draft: what was typed meanwhile stays.
        this.draft.update((draft) =>
          Object.fromEntries(
            Object.entries(draft).filter(([key, value]) => !(key in patch) || patch[key as RemoteField] !== value)
          )
        );
        this.rowFailureState.set(undefined);
        await this.reload();
      },
      undefined,
      field
    );
  }

  private async attempt(action: RemoteAction, pin?: string, field?: RemoteField): Promise<void> {
    this.busyState.set(true);
    try {
      await action(pin);
      if (!field) this.failure.set(undefined);
      this.pinOpenState.set(false);
      this.pinFailure.set(undefined);
      this.pinKindState.set("confirmation");
      this.pending = undefined;
    } catch (error: unknown) {
      if ((error as { status?: number })?.status === 401) {
        const kind = this.pinKindOf(error);
        this.pinKindState.set(kind);
        if (kind === "entry" && this.current()?.pinTurnedOff === true) {
          this.cancelPin();
          void this.reload();
          return;
        }
        this.pending = (next) => void this.attempt(action, next, field);
        this.pinFailure.set(
          pin ? this.text(kind === "entry" ? "remote.qr.entryPinWrong" : "remote.panel.pinWrong") : undefined
        );
        this.pinOpenState.set(true);
        if (kind === "entry" && pin) void this.reload();
      } else if (field) {
        this.rowFailureState.set({ field, reason: messageOf(error) });
      } else {
        this.failure.set(messageOf(error));
      }
    } finally {
      this.busyState.set(false);
    }
  }

  /** Which PIN a 401 asks for, by the name of the error the server answered. */
  private pinKindOf(error: unknown): RemotePinKind {
    const name = (error as { errorName?: unknown })?.errorName;
    return name === "RemoteEntryPinRequiredError" || name === "RemoteUnauthorizedError"
      ? "entry"
      : "confirmation";
  }

  private reset(): void {
    this.stopUpdates?.();
    this.current.set(undefined);
    this.saved.set(undefined);
    this.device.set(false);
    this.failure.set(undefined);
    this.rowFailureState.set(undefined);
    this.cancelPin();
  }

  private text(key: string): string {
    return this.translate ? (this.translate.instant(key) as string) : key;
  }
}

function messageOf(error: unknown): string {
  return (error as Error)?.message ?? String(error);
}
