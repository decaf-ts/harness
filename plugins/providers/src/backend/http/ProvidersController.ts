import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  ProviderConnectionTestResult,
  ProviderDefaultView,
  ProviderModelTestRequest,
  ProviderModelTestResult,
  ProviderModelsRequest,
  ProviderModelsResult,
  ProviderRemovalResult,
  ProviderSettingsSave,
  ProviderSettingsView,
  ProviderUpdateRequest,
  ProviderWriteRequest,
} from "../../shared/contracts";
import { ProviderValidationError } from "../../shared/errors";
import { ProvidersService } from "../services/ProvidersService";
function providers(): ProvidersService {
  return Service.get<ProvidersService>("harness-providers");
}

/**
 * @description REST surface for user-managed LLM providers
 * @summary Mounted at `/providers` only while the providers plugin is enabled;
 * disabling the plugin unmounts the controller so every route answers `404`.
 * Responses never contain a resolved key: provider rows expose only a
 * credential reference token. `GET /ai/providers` remains the combined built-in
 * plus custom catalog read model.
 * @class ProvidersController
 * @category Providers
 */
@Controller("providers")
export class ProvidersController {
  static readonly description =
    "Serves user-managed LLM provider CRUD, default selection, and connection-test endpoints.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List persisted custom providers
   * @return {Promise<ProviderSettingsView[]>} the custom provider views.
   */
  @Get()
  list(): Promise<ProviderSettingsView[]> {
    return providers().list(this.context);
  }

  /**
   * @description Read the persisted default selection
   * @return {Promise<ProviderDefaultView | undefined>} the default, if set.
   */
  @Get("default")
  getDefault(): Promise<ProviderDefaultView | undefined> {
    return providers().getDefault(this.context);
  }

  /**
   * @description Persist a validated default provider/model
   * @param {Object} body - the provider and optional model.
   * @return {Promise<ProviderDefaultView>} the persisted default.
   * @throws {ProviderValidationError} when the provider or model is invalid.
   */
  @Put("default")
  setDefault(
    @Body() body: { provider?: string; model?: string }
  ): Promise<ProviderDefaultView> {
    const provider =
      body && typeof body.provider === "string" ? body.provider : "";
    if (!provider.trim()) {
      throw new ProviderValidationError("A provider id is required");
    }
    return providers().setDefault(provider, body?.model, this.context);
  }

  /**
   * @description Add a custom provider
   * @param {ProviderWriteRequest} body - the provider descriptor.
   * @return {Promise<ProviderSettingsView>} the created provider.
   */
  @Post()
  create(@Body() body: ProviderWriteRequest): Promise<ProviderSettingsView> {
    return providers().create(body, this.context);
  }

  /**
   * @description List the models of a provider, saved or still in the form
   * @param {ProviderModelsRequest} body - the address, protocol and key to use.
   * @return {Promise<ProviderModelsResult>} the model records of the provider.
   */
  @Post("models")
  @HttpCode(200)
  models(@Body() body: ProviderModelsRequest): Promise<ProviderModelsResult> {
    return providers().listModels(body, this.context);
  }

  /**
   * @description Read one custom provider
   * @param {string} id - the provider id.
   * @return {Promise<ProviderSettingsView>} the provider view.
   */
  @Get(":id")
  get(@Param("id") id: string): Promise<ProviderSettingsView> {
    return providers().get(id, this.context);
  }

  /**
   * @description Update a custom provider
   * @param {string} id - the provider id.
   * @param {ProviderUpdateRequest} body - the fields to replace.
   * @return {Promise<ProviderSettingsView>} the updated provider.
   */
  @Put(":id")
  update(
    @Param("id") id: string,
    @Body() body: ProviderUpdateRequest
  ): Promise<ProviderSettingsView> {
    return providers().update(id, body, this.context);
  }

  /**
   * @description Persist a settings-form save
   * @param {string} id - the provider id.
   * @param {ProviderSettingsSave} body - the provider id and field values.
   * @return {Promise<ProviderSettingsView>} the updated provider.
   */
  @Put(":id/settings")
  saveSettings(
    @Param("id") id: string,
    @Body() body: ProviderSettingsSave
  ): Promise<ProviderSettingsView> {
    return providers().saveSettings(
      { providerId: id, values: body?.values ?? {} },
      this.context
    );
  }

  /**
   * @description Remove a custom provider
   * @param {string} id - the provider id.
   * @return {Promise<ProviderRemovalResult>} deletion result and pinned sessions.
   */
  @Delete(":id")
  remove(@Param("id") id: string): Promise<ProviderRemovalResult> {
    return providers().remove(id, this.context);
  }

  /**
   * @description Run the SSRF-guarded connection test
   * @param {string} id - the provider id.
   * @return {Promise<ProviderConnectionTestResult>} the secret-safe result.
   */
  @Post(":id/test")
  test(@Param("id") id: string): Promise<ProviderConnectionTestResult> {
    return providers().test(id, this.context);
  }

  /**
   * @description Send one minimal message to a model with the values of the form, saving nothing
   * @param {ProviderModelTestRequest} body - the model, address, protocol and optional key.
   * @return {Promise<ProviderModelTestResult>} the secret-safe result.
   */
  @Post("test-model")
  @HttpCode(200)
  testModelInForm(
    @Body() body: ProviderModelTestRequest
  ): Promise<ProviderModelTestResult> {
    return providers().testModelInForm(body ?? ({} as ProviderModelTestRequest), this.context);
  }

  /**
   * @description Send one minimal message to a model of a saved provider
   * @param {string} id - the provider id.
   * @param {Object} body - the model id; in the body, as model ids may contain `/`.
   * @return {Promise<ProviderModelTestResult>} the secret-safe result.
   */
  @Post(":id/test-model")
  @HttpCode(200)
  testModel(
    @Param("id") id: string,
    @Body() body: { model?: string }
  ): Promise<ProviderModelTestResult> {
    return providers().testModel(id, body?.model ?? "", this.context);
  }
}
