import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import {
  HarnessRunnersPage,
  type HarnessContributionCatalogLike,
} from "@decaf-ts/for-angular/harness-ui";
import { Logging } from "@decaf-ts/logging";
import { asError } from "../../utils/errors";
import { HarnessApiClient } from "../../services/harness-api.client";
import { HarnessRunnersApi } from "../../services/harness-runners.client";
import {
  mergeRunnerView,
  type HarnessRunnerAssignmentIntent,
  type HarnessRunnerCatalogView,
  type HarnessRunnerPending,
  type HarnessRunnerView,
} from "../../services/harness-runners.types";

/**
 * @description Runners route composition
 * @summary Reads the authoritative runner snapshot from `GET /runners` and
 * hands it to {@link HarnessRunnersPage}, which renders each runner's health,
 * credential, registration, and assignment state. The host performs the
 * backend register/assign mutations and only reflects the state returned by the
 * server; no optimistic success is shown.
 * @class RunnersPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-runners-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessRunnersPage],
  template: `
    <ngx-decaf-harness-runners-page
      data-testid="runners-page"
      [catalog]="catalog()"
      [snapshot]="snapshot()"
      [loading]="loading()"
      [error]="error()"
      [pending]="pending()"
      (refresh)="reload()"
      (registerRunner)="register($event)"
      (assignRunner)="assign($event)"
    />
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        overflow: auto;
      }
    `,
  ],
})
export class RunnersPage implements OnInit {
  private readonly api = inject(HarnessRunnersApi);
  private readonly contributions = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessRunnersPage");
  readonly catalog = signal<HarnessContributionCatalogLike | null>(null);
  readonly snapshot = signal<HarnessRunnerCatalogView | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly pending = signal<HarnessRunnerPending | null>(null);

  ngOnInit(): void {
    this.loadCatalog();
    this.reload();
  }

  private loadCatalog(): void {
    this.contributions
      .uiContributions()
      .then((catalog) => this.catalog.set(catalog))
      .catch((error: unknown) => {
        this.log.warn(
          `Runner contributions unavailable: ${asError(error).message}`,
        );
      });
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .catalog()
      .then((snapshot) => {
        this.snapshot.set(snapshot);
        this.loading.set(false);
      })
      .catch((error: unknown) => {
        this.log.warn(`Runner catalog unavailable: ${asError(error).message}`);
        this.error.set(asError(error).message);
        this.loading.set(false);
      });
  }

  register(id: string): void {
    if (this.pending()) return;
    this.pending.set({ runnerId: id, action: "register" });
    this.error.set(null);
    this.api
      .register(id)
      .then((view) => this.apply(view))
      .catch((error: unknown) => this.fail(error))
      .finally(() => this.pending.set(null));
  }

  assign(intent: HarnessRunnerAssignmentIntent): void {
    if (this.pending()) return;
    this.pending.set({
      runnerId: intent.id,
      action: intent.assigned ? "assign" : "unassign",
    });
    this.error.set(null);
    this.api
      .assign(intent.id, intent.assigned)
      .then((view) => this.apply(view))
      .catch((error: unknown) => this.fail(error))
      .finally(() => this.pending.set(null));
  }

  private apply(view: HarnessRunnerView): void {
    const current = this.snapshot();
    if (!current) return;
    this.snapshot.set(mergeRunnerView(current, view));
  }

  private fail(error: unknown): void {
    const detail = asError(error).message;
    this.log.warn(`Runner mutation failed: ${detail}`);
    this.error.set(detail);
  }
}
