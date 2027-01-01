import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import type {
  PromptStudioCompletionView,
  PromptStudioDatasetSummary,
  PromptStudioModelInfo,
  PromptStudioPromptView,
  PromptStudioPromptSummary,
  PromptStudioVariablePair,
} from "../shared/contracts.js";
import { PromptRunService } from "./services/PromptRunService.js";
import { PromptStudioService } from "./services/PromptStudioService.js";

function studio(): PromptStudioService {
  return Service.get<PromptStudioService>("harness-prompt-studio");
}

function runs(): PromptRunService {
  return Service.get<PromptRunService>("harness-prompt-studio-runs");
}

/**
 * @description REST surface of Prompt Studio
 * @summary Mounted at `/prompt-studio`; authenticated and held to the device
 * route list like every route of the server.
 * @class PromptStudioController
 * @category Plugins
 */
@Controller("prompt-studio")
export class PromptStudioController {
  static readonly description =
    "Prompt Studio prompts, completions, datasets and model information at /prompt-studio.";

  @Get("projects/:projectId/prompts")
  listPrompts(
    @Param("projectId") projectId: string
  ): Promise<PromptStudioPromptSummary[]> {
    return studio().listPrompts(projectId);
  }

  @Post("projects/:projectId/prompts")
  createPrompt(
    @Param("projectId") projectId: string,
    @Body() body: unknown
  ): Promise<PromptStudioPromptView> {
    return studio().createPrompt(projectId, body);
  }

  @Get("projects/:projectId/variables")
  listProjectVariables(
    @Param("projectId") projectId: string
  ): Promise<PromptStudioVariablePair[]> {
    return studio().listProjectVariables(projectId);
  }

  @Put("projects/:projectId/variables")
  putProjectVariables(
    @Param("projectId") projectId: string,
    @Body() body: unknown
  ): Promise<PromptStudioVariablePair[]> {
    return studio().putProjectVariables(projectId, body);
  }

  @Get("projects/:projectId/datasets")
  listDatasets(
    @Param("projectId") projectId: string
  ): Promise<PromptStudioDatasetSummary[]> {
    return studio().listDatasets(projectId);
  }

  @Get("prompts/:id")
  getPrompt(@Param("id") id: string): Promise<PromptStudioPromptView> {
    return studio().getPrompt(id);
  }

  @Patch("prompts/:id")
  patchPrompt(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<PromptStudioPromptView> {
    return studio().patchPrompt(id, body);
  }

  @Post("prompts/:id/duplicate")
  duplicatePrompt(@Param("id") id: string): Promise<PromptStudioPromptView> {
    return studio().duplicatePrompt(id);
  }

  @Delete("prompts/:id")
  @HttpCode(204)
  async deletePrompt(@Param("id") id: string): Promise<void> {
    await studio().deletePrompt(id);
  }

  @Post("prompts/:id/completions")
  @HttpCode(202)
  generate(
    @Param("id") id: string
  ): Promise<PromptStudioCompletionView> {
    return runs().generate(id);
  }

  @Get("prompts/:id/completions")
  listCompletions(
    @Param("id") id: string,
    @Query("page") page: unknown,
    @Query("limit") limit: unknown
  ) {
    return studio().listCompletions(id, page, limit);
  }

  @Post("completions/:id/cancel")
  @HttpCode(200)
  cancel(@Param("id") id: string): Promise<PromptStudioCompletionView> {
    return runs().cancel(id);
  }

  @Get("models/info")
  modelInfo(
    @Query("provider") provider: unknown,
    @Query("model") model: unknown
  ): Promise<PromptStudioModelInfo> {
    return studio().modelInfo(provider, model);
  }
}
