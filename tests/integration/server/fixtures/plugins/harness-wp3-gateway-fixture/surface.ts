import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";
import {
  Adapter,
  column,
  pk,
  query,
  repository,
  Repository,
  route,
  table,
} from "@decaf-ts/core";
import {
  Model,
  model,
  required,
  type ModelArg,
} from "@decaf-ts/decorator-validation";
import { featureFlag } from "@decaf-ts/integrations/feature-flags";
import { SettingsService } from "../../../../../../src/backend/server/services/SettingsService";

export const WP3_GATEWAY_SURFACE_GLOBAL = "__HARNESS_WP3_GATEWAY_FIXTURE__";

@table("wp3_widgets")
@model()
export class Wp3Widget extends Model {
  constructor(data?: ModelArg<Wp3Widget>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  label!: string;

  @column()
  note?: string;
}

@repository(Wp3Widget, "ram")
export class Wp3WidgetRepository extends Repository<
  Wp3Widget,
  Adapter<any, any, any, any>
> {
  constructor(adapter: Adapter<any, any, any, any>) {
    super(adapter, Wp3Widget);
  }

  @query()
  async findByLabel(label: string): Promise<Wp3Widget[]> {
    throw new Error(
      `@query decorator should have replaced findByLabel (${label})`
    );
  }

  @route("GET", "metadata/summary/:id")
  @featureFlag({ hideAs: 404 }, "wp3.gate.summary")
  async summary(id: string) {
    return { id, marker: "WP3_SUMMARY", source: "wp3-route" };
  }
}

@table("wp3_suppressed_models")
@model()
export class Wp3SuppressedModel extends Model {
  constructor(data?: ModelArg<Wp3SuppressedModel>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  label!: string;
}

@featureFlag({ routes: "request", hideAs: 403 }, "wp3.gate.model403")
@table("wp3_gated_models")
@model()
export class Wp3GatedModel extends Model {
  constructor(data?: ModelArg<Wp3GatedModel>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  label!: string;
}

@featureFlag({ routes: "request", hideAs: 404 }, "wp3.gate.model404")
@table("wp3_gated_hidden_models")
@model()
export class Wp3GatedHiddenModel extends Model {
  constructor(data?: ModelArg<Wp3GatedHiddenModel>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  label!: string;
}

@Controller("wp3-gateway")
export class Wp3ProbeController {
  @Get("ping")
  ping() {
    return { reply: "WP3 PROBE OK" };
  }
}

@Controller("wp3-gates")
export class Wp3GateController {
  @Get("open")
  open() {
    return { open: true };
  }

  @Get("hidden")
  @featureFlag("wp3.gate.controller404")
  hidden() {
    return { hidden: true };
  }

  @Get("forbidden")
  @featureFlag({ hideAs: 403 }, "wp3.gate.controller403")
  forbidden() {
    return { forbidden: true };
  }
}

@Controller("wp3-di")
export class Wp3DiController {
  constructor(private readonly settings: SettingsService) {}

  @Get("settings")
  async settingsSummary() {
    const current = await this.settings.get();
    return {
      hasSettings: true,
      id: current.id,
      guard: current.values?.guard,
    };
  }
}

/**
 * Publishes the decorated fixture classes for the raw-ESM plugin entry.
 */
export function installWp3Surface(): void {
  (globalThis as Record<string, unknown>)[WP3_GATEWAY_SURFACE_GLOBAL] = {
    Wp3Widget,
    Wp3SuppressedModel,
    Wp3GatedModel,
    Wp3GatedHiddenModel,
    Wp3ProbeController,
    Wp3GateController,
    Wp3DiController,
  };
}
