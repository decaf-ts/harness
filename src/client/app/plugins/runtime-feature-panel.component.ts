import { Component, Input, OnInit, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";

function resolveHarnessApiBase(): string {
  const scope = globalThis as unknown as Record<string, unknown>;
  const configured = scope["HARNESS_API_BASE_URL"];
  if (typeof configured === "string" && configured.length) {
    return configured.replace(/\/+$/, "");
  }
  return "http://127.0.0.1:3080";
}

/**
 * @description Renders the panel a creator runtime feature contributes.
 * @summary The creator console scaffolds this panel with an `endpoint` prop
 * that points at the route the same runtime feature registers on the backend.
 * The panel calls that route and shows its reply, so an applied and enabled
 * feature proves both halves of the contribution live, without a restart.
 * @class RuntimeFeaturePanelComponent
 * @category Client
 */
@Component({
  selector: "harness-runtime-feature-panel",
  standalone: true,
  template: `
    <div class="runtime-feature-panel">
      <button
        type="button"
        class="runtime-feature-panel__button"
        (click)="ping()"
      >
        Ping
      </button>
      <span
        class="runtime-feature-panel__result"
        role="status"
        aria-live="polite"
        data-runtime-feature-result
        >{{ result() }}</span
      >
    </div>
  `,
  styles: [
    `
      .runtime-feature-panel {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.5rem 0.75rem;
        border: 1px solid var(--dsw-alias-border-subtle, #d1d5db);
        border-radius: var(--dsw-alias-radius-sm, 0.375rem);
        background: var(--dsw-alias-surface-raised, #ffffff);
        color: var(--dsw-alias-label-primary, #111827);
      }
      .runtime-feature-panel__button {
        padding: 0.375rem 0.75rem;
        border: 1px solid var(--dsw-alias-border-primary, #2563eb);
        border-radius: var(--dsw-alias-radius-sm, 0.375rem);
        background: var(--dsw-alias-surface-raised, #ffffff);
        color: var(--dsw-alias-label-primary, #111827);
        font: inherit;
        cursor: pointer;
      }
      .runtime-feature-panel__button:focus-visible {
        outline: 2px solid var(--dsw-alias-border-primary, #2563eb);
        outline-offset: 2px;
      }
      .runtime-feature-panel__result {
        font-size: 0.875rem;
        font-weight: 600;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
    `,
  ],
})
export class RuntimeFeaturePanelComponent implements OnInit {
  private readonly log = Logging.for("RuntimeFeaturePanel");

  /** Absolute backend path the runtime feature registered. */
  @Input() endpoint = "";

  /** Expected reply used before the first successful call. */
  @Input() reply = "DUMMY PLUGIN OK";

  readonly result = signal("");

  ngOnInit(): void {
    if (this.endpoint) void this.ping();
  }

  async ping(): Promise<void> {
    if (!this.endpoint) return;
    try {
      const response = await fetch(`${resolveHarnessApiBase()}${this.endpoint}`, {
        headers: { Accept: "text/plain" },
      });
      const text = (await response.text()).trim();
      this.result.set(text);
      const documentRef = (globalThis as unknown as { document?: Document })
        .document;
      documentRef?.documentElement?.setAttribute(
        "data-runtime-feature-ping",
        text,
      );
    } catch (error: unknown) {
      this.log.warn(
        `Runtime feature ping failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      this.result.set("RUNTIME FEATURE PING FAILED");
    }
  }
}
