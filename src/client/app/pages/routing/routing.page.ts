import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import type { LlmProviderDescriptor } from "../../../../core/llm/decorators";
import {
  HARNESS_ROUTING_ROLES,
  HarnessApiClient,
  type HarnessRoutingPlan,
  type HarnessRoutingPolicy,
  type HarnessRoutingRole,
  type HarnessRoutingSelection,
} from "../../services/harness-api.client";
import { asError } from "../../utils/errors";

type Draft = Record<HarnessRoutingRole, { provider: string; model: string }>;

interface ResolvedRow {
  role: HarnessRoutingRole;
  selection: HarnessRoutingSelection;
}

function emptyDrafts(): Draft {
  return {
    primary: { provider: "", model: "" },
    cheap: { provider: "", model: "" },
    fallback: { provider: "", model: "" },
  };
}

@Component({
  selector: "ngx-harness-routing-page",
  templateUrl: "./routing.page.html",
  styleUrls: ["./routing.page.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DecafTranslatePipe],
  standalone: true,
})
export class RoutingPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly translate = inject(TranslateService);
  private readonly log = Logging.for("HarnessRoutingPage");

  readonly roles = HARNESS_ROUTING_ROLES;
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly plan = signal<HarnessRoutingPlan | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly providers = signal<LlmProviderDescriptor[]>([]);
  readonly drafts = signal<Draft>(emptyDrafts());
  readonly saving = signal(false);
  readonly saveState = signal<"idle" | "saved" | "error">("idle");
  readonly saveError = signal<string | null>(null);

  readonly resolvedRows = computed<ResolvedRow[]>(() => {
    const plan = this.plan();
    if (!plan?.configured) return [];
    return this.roles
      .map((role) => ({ role, selection: plan.plan?.[role] }))
      .filter(
        (row): row is ResolvedRow =>
          !!row.selection?.provider && !!row.selection?.model,
      );
  });

  readonly chainOrder = computed(() =>
    this.resolvedRows()
      .map((row) => row.role)
      .join(" \u2192 "),
  );

  readonly configured = computed(() => this.plan()?.configured === true);

  readonly modelSuggestions = computed<Record<HarnessRoutingRole, string[]>>(() => {
    const providers = this.providers();
    const drafts = this.drafts();
    const result = {} as Record<HarnessRoutingRole, string[]>;
    for (const role of this.roles) {
      const provider = providers.find(
        (entry) => entry.id === drafts[role].provider,
      );
      result[role] = provider?.models ?? [];
    }
    return result;
  });

  ngOnInit(): void {
    void this.load();
  }

  roleLabelKey(role: HarnessRoutingRole): string {
    return `harness.routing.role.${role}`;
  }

  draftValue(role: HarnessRoutingRole, field: "provider" | "model"): string {
    return this.drafts()[role][field];
  }

  setDraft(
    role: HarnessRoutingRole,
    field: "provider" | "model",
    value: string,
  ): void {
    this.drafts.update((current) => ({
      ...current,
      [role]: { ...current[role], [field]: value },
    }));
    this.saveState.set("idle");
    this.saveError.set(null);
  }

  onProviderChange(role: HarnessRoutingRole, value: string): void {
    const provider = this.providers().find((entry) => entry.id === value);
    this.drafts.update((current) => {
      const model = current[role].model;
      const nextModel =
        provider && !provider.models.includes(model)
          ? provider.defaultModel ?? provider.models[0] ?? ""
          : model;
      return {
        ...current,
        [role]: { provider: value, model: nextModel },
      };
    });
    this.saveState.set("idle");
    this.saveError.set(null);
  }

  async load(): Promise<void> {
    this.status.set("loading");
    this.loadError.set(null);
    try {
      const providersPromise = this.api.aiProviders().catch((error: unknown) => {
        this.log.warn(`AI provider catalogue unavailable: ${String(error)}`);
        return [] as LlmProviderDescriptor[];
      });
      const [plan, providers] = await Promise.all([
        this.api.routingPlan(),
        providersPromise,
      ]);
      this.providers.set(providers);
      this.applyPlan(plan);
      this.status.set("ready");
    } catch (error: unknown) {
      this.loadError.set(asError(error).message);
      this.status.set("error");
    }
  }

  private applyPlan(plan: HarnessRoutingPlan): void {
    this.plan.set(plan);
    const drafts = emptyDrafts();
    for (const role of this.roles) {
      const selection = plan.configured ? plan.plan?.[role] : undefined;
      drafts[role] = {
        provider: selection?.provider ?? "",
        model: selection?.model ?? "",
      };
    }
    this.drafts.set(drafts);
  }

  private buildPolicy(): HarnessRoutingPolicy | null {
    const drafts = this.drafts();
    const knownProviders = this.providers();
    const policy: HarnessRoutingPolicy = {};
    for (const role of this.roles) {
      const provider = drafts[role].provider.trim();
      const model = drafts[role].model.trim();
      if (model && !provider) {
        this.saveState.set("error");
        this.saveError.set(
          this.translate.instant("harness.routing.validation.providerRequired", {
            role: this.translate.instant(this.roleLabelKey(role)),
          }),
        );
        return null;
      }
      if (
        provider &&
        knownProviders.length > 0 &&
        !knownProviders.some((entry) => entry.id === provider)
      ) {
        this.saveState.set("error");
        this.saveError.set(
          this.translate.instant("harness.routing.validation.unknownProvider", {
            provider,
          }),
        );
        return null;
      }
      if (!provider && !model) continue;
      policy[role] = {
        ...(provider ? { provider } : {}),
        ...(model ? { model } : {}),
      };
    }
    return policy;
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    const policy = this.buildPolicy();
    if (!policy) return;
    this.saving.set(true);
    this.saveState.set("idle");
    this.saveError.set(null);
    try {
      const plan = await this.api.setRoutingPolicy(policy);
      if (plan.configured) {
        this.applyPlan(plan);
        this.saveState.set("saved");
      } else {
        this.plan.set(plan);
        this.saveState.set("error");
        this.saveError.set(
          plan.reason || this.translate.instant("harness.routing.empty.body"),
        );
      }
    } catch (error: unknown) {
      this.saveState.set("error");
      this.saveError.set(asError(error).message);
    } finally {
      this.saving.set(false);
    }
  }

  reset(): void {
    void this.load();
  }
}
