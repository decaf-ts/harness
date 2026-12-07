import { Injectable, inject } from "@angular/core";
import { LocaleRuntime, LocaleLoader } from "../core/locale";
import { ResourceRegistry } from "../core/resources";
import { ScriptRealmRegistry } from "../core/script-realm";
import {
  ShortcutRegistry,
  detectEnvironment,
  installKeyboard,
} from "../core/shortcuts";
import type {
  ShortcutConfigSnapshot,
  ShortcutFixedInput,
} from "../core/shortcuts";
import {
  ReconnectingSseStream,
  type ConnectionRecoveryConfig,
  type ConnectionState,
  type SseFrame,
} from "../core/connection";
import { HarnessApiClient } from "./harness-api.client";

export interface HarnessSessionStreamHandlers {
  onFrame(frame: SseFrame): void;
  onError?(error: unknown): void;
  onStateChange?(state: ConnectionState): void;
  onConnected?(cursor: number | undefined): void;
}

export interface HarnessClientCoreOptions {
  readonly recovery?: ConnectionRecoveryConfig;
  readonly onShortcutInput?: (input: ShortcutFixedInput) => void;
}

@Injectable({ providedIn: "root" })
export class HarnessClientCoreService {
  private readonly api = inject(HarnessApiClient);
  readonly locale: LocaleRuntime;
  readonly localeLoader: LocaleLoader;
  readonly shortcuts: ShortcutRegistry;
  readonly resources = new ResourceRegistry();
  readonly scriptRealms = new ScriptRealmRegistry();

  constructor() {
    const documentRef =
      typeof document === "undefined" ? undefined : document;
    this.locale = new LocaleRuntime({ document: documentRef });
    this.localeLoader = new LocaleLoader(this.locale);
    const environment =
      documentRef && typeof navigator !== "undefined"
        ? detectEnvironment(documentRef, navigator)
        : { runtime: "web" as const, platform: "linux" as const };
    this.shortcuts = new ShortcutRegistry(
      environment.runtime,
      environment.platform,
    );
  }

  configureShortcuts(config: ShortcutConfigSnapshot): void {
    this.shortcuts.configure(config);
  }

  installShortcuts(
    windowRef: Window | undefined = typeof window === "undefined"
      ? undefined
      : window,
    options: HarnessClientCoreOptions = {},
  ): () => void {
    if (!windowRef) return () => undefined;
    return installKeyboard(
      windowRef,
      this.shortcuts,
      options.onShortcutInput,
    );
  }

  openSessionStream(
    sessionId: string,
    handlers: HarnessSessionStreamHandlers,
    options: HarnessClientCoreOptions = {},
  ): ReconnectingSseStream {
    const stream = new ReconnectingSseStream({
      open: ({ cursor, signal }) =>
        this.api.openSessionStream(sessionId, cursor, signal),
      onFrame: handlers.onFrame,
      onError: handlers.onError,
      onStateChange: handlers.onStateChange,
      onConnected: handlers.onConnected,
      recovery: options.recovery,
    });
    return stream;
  }

}
