import { Component, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";

function resolveDummyApiBase(): string {
  const scope = globalThis as unknown as Record<string, unknown>;
  const configured = scope["HARNESS_API_BASE_URL"];
  if (typeof configured === "string" && configured.length) {
    return configured.replace(/\/+$/, "");
  }
  return "http://127.0.0.1:3080";
}

@Component({
  selector: "harness-dummy-plugin-panel",
  standalone: true,
  template: `
    <div class="dummy-plugin-panel">
      <button
        type="button"
        class="dummy-plugin-panel__button"
        (click)="ping()"
      >
        Click me
      </button>
      <span
        class="dummy-plugin-panel__result"
        role="status"
        aria-live="polite"
        data-dummy-result
        >{{ result() }}</span
      >
    </div>
  `,
  styles: [
    `
      .dummy-plugin-panel {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.5rem 0.75rem;
        border: 1px solid var(--dsw-alias-border-subtle, #d1d5db);
        border-radius: var(--dsw-alias-radius-sm, 0.375rem);
        background: var(--dsw-alias-surface-raised, #ffffff);
        color: var(--dsw-alias-label-primary, #111827);
      }
      .dummy-plugin-panel__button {
        padding: 0.375rem 0.75rem;
        border: 1px solid var(--dsw-alias-border-primary, #2563eb);
        border-radius: var(--dsw-alias-radius-sm, 0.375rem);
        background: var(--dsw-alias-surface-raised, #ffffff);
        color: var(--dsw-alias-label-primary, #111827);
        font: inherit;
        cursor: pointer;
      }
      .dummy-plugin-panel__button:focus-visible {
        outline: 2px solid var(--dsw-alias-border-primary, #2563eb);
        outline-offset: 2px;
      }
      .dummy-plugin-panel__result {
        font-size: 0.875rem;
        font-weight: 600;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
    `,
  ],
})
export class DummyPluginPanelComponent {
  private readonly log = Logging.for("DummyPluginPanel");

  readonly result = signal("");

  async ping(): Promise<void> {
    try {
      const response = await fetch(`${resolveDummyApiBase()}/dummy/ping`, {
        headers: { Accept: "text/plain" },
      });
      const text = (await response.text()).trim();
      this.result.set(text);
      const documentRef = (globalThis as unknown as { document?: Document })
        .document;
      documentRef?.documentElement?.setAttribute("data-dummy-ping", text);
    } catch (error: unknown) {
      this.log.warn(
        `Dummy ping failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      this.result.set("DUMMY PING FAILED");
    }
  }
}
