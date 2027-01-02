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
  Res,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import type {
  PromptStudioBatchCancelView,
  PromptStudioDashboardView,
  PromptStudioImportResult,
  PromptStudioBatchView,
  PromptStudioCompletionPage,
  PromptStudioCodeSandboxView,
  PromptStudioCompletionView,
  PromptStudioDatasetSummary,
  PromptStudioDatasetView,
  PromptStudioDeletedCount,
  PromptStudioItemView,
  PromptStudioModelInfo,
  PromptStudioPromptView,
  PromptStudioPromptSummary,
  PromptStudioRatingCounts,
  PromptStudioVariablePair,
  PromptStudioVariantVersion,
} from "../shared/contracts.js";
import { dashboardView } from "./services/dashboard.js";
import {
  PromptExportService,
  type PromptStudioExportFile,
} from "./services/PromptExportService.js";
import { CodeEvaluatorRunner } from "./services/CodeEvaluatorRunner.js";
import { PromptRunService } from "./services/PromptRunService.js";
import { PromptStudioService } from "./services/PromptStudioService.js";
import { PROMPT_STUDIO_CODE_RUNNER_SERVICE } from "../shared/constants.js";

function studio(): PromptStudioService {
  return Service.get<PromptStudioService>("harness-prompt-studio");
}

function codeRunner(): CodeEvaluatorRunner {
  return Service.get<CodeEvaluatorRunner>(PROMPT_STUDIO_CODE_RUNNER_SERVICE);
}

function runs(): PromptRunService {
  return Service.get<PromptRunService>("harness-prompt-studio-runs");
}

function exporter(): PromptExportService {
  return Service.get<PromptExportService>("harness-prompt-studio-export");
}

/** Response writer of a file download route, written directly (the plugin gateway does not stream). */
interface PromptStudioFileResponse {
  setHeader(name: string, value: string | number): void;
  status(code: number): PromptStudioFileResponse;
  end(body?: Uint8Array | Buffer): void;
}

/** Send an exported file with its name and type. */
function sendFile(
  response: PromptStudioFileResponse,
  file: PromptStudioExportFile
): void {
  response.setHeader("Content-Type", file.contentType);
  response.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
  response.setHeader("Content-Length", file.bytes.byteLength);
  response.setHeader("Cache-Control", "no-store");
  response.status(200);
  response.end(Buffer.from(file.bytes));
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

  @Get("projects/:projectId/dashboard")
  dashboard(@Param("projectId") projectId: string): Promise<PromptStudioDashboardView> {
    return dashboardView(studio(), projectId);
  }

  @Get("prompts/:id/export")
  async exportPrompt(
    @Param("id") id: string,
    @Query("format") format: unknown,
    @Query("variables") variables: unknown,
    @Res() response: PromptStudioFileResponse
  ): Promise<void> {
    const file = await exporter().promptExport(id, format, variables);
    sendFile(response, file);
  }

  @Get("prompts/:id/completions/export")
  async exportCompletions(
    @Param("id") id: string,
    @Query("format") format: unknown,
    @Query("apply") apply: unknown,
    @Query("info") info: unknown,
    @Query("ratings") ratings: unknown,
    @Query("settings") settings: unknown,
    @Query("prompts") prompts: unknown,
    @Query("search") search: unknown,
    @Query("rating") rating: unknown,
    @Query("ref") ref: unknown,
    @Query("archived") archived: unknown,
    @Query("completionId") completionId: unknown,
    @Res() response: PromptStudioFileResponse
  ): Promise<void> {
    const file = await exporter().completionsExport(id, {
      format,
      apply,
      info,
      ratings,
      settings,
      prompts,
      search,
      rating,
      ref,
      archived,
      completionId,
    });
    sendFile(response, file);
  }

  @Get("projects/:projectId/export")
  async exportProject(
    @Param("projectId") projectId: string,
    @Query("completions") completions: unknown,
    @Res() response: PromptStudioFileResponse
  ): Promise<void> {
    const file = await exporter().projectExport(projectId, completions);
    sendFile(response, file);
  }

  @Post("projects/:projectId/import")
  @HttpCode(201)
  importProject(
    @Param("projectId") projectId: string,
    @Body() body: unknown
  ): Promise<PromptStudioImportResult> {
    return exporter().importProject(projectId, body);
  }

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

  @Post("projects/:projectId/datasets")
  createDataset(
    @Param("projectId") projectId: string,
    @Body() body: unknown
  ): Promise<PromptStudioDatasetView> {
    return studio().createDataset(projectId, body);
  }

  @Get("datasets/:id")
  getDataset(@Param("id") id: string): Promise<PromptStudioDatasetView> {
    return studio().getDataset(id);
  }

  @Patch("datasets/:id")
  patchDataset(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<PromptStudioDatasetView> {
    return studio().patchDataset(id, body);
  }

  @Delete("datasets/:id/items")
  deleteDatasetItems(
    @Param("id") id: string
  ): Promise<PromptStudioDeletedCount> {
    return studio().deleteDatasetItems(id);
  }

  @Delete("datasets/:id")
  @HttpCode(204)
  async deleteDataset(@Param("id") id: string): Promise<void> {
    await studio().deleteDataset(id);
  }

  @Post("datasets/:id/items")
  createItem(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<PromptStudioItemView> {
    return studio().createItem(id, body);
  }

  @Patch("items/:id")
  patchItem(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<PromptStudioItemView> {
    return studio().patchItem(id, body);
  }

  @Delete("items/:id")
  @HttpCode(204)
  async deleteItem(@Param("id") id: string): Promise<void> {
    await studio().deleteItem(id);
  }

  @Post("prompts/:id/batches")
  @HttpCode(202)
  createBatch(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<PromptStudioBatchView> {
    return runs().createBatch(id, body);
  }

  @Post("batches/:id/cancel")
  @HttpCode(200)
  cancelBatch(@Param("id") id: string): Promise<PromptStudioBatchCancelView> {
    return runs().cancelBatch(id);
  }

  @Get("prompts/:id/evaluators")
  listEvaluators(@Param("id") id: string): Promise<any[]> {
    return studio().listEvaluators(id);
  }

  @Post("prompts/:id/evaluators")
  createEvaluator(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<any> {
    return studio().createEvaluatorFromBody(id, body);
  }

  @Patch("evaluators/:id")
  patchEvaluator(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<any> {
    return studio().patchEvaluator(id, body);
  }

  @Delete("evaluators/:id")
  @HttpCode(204)
  async deleteEvaluator(@Param("id") id: string): Promise<void> {
    await studio().deleteEvaluator(id);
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
    @Query("limit") limit: unknown,
    @Query("rating") rating: unknown,
    @Query("search") search: unknown,
    @Query("ref") ref: unknown,
    @Query("archived") archived: unknown
  ): Promise<PromptStudioCompletionPage> {
    return studio().listCompletions(id, page, limit, {
      rating,
      search,
      ref,
      archived,
    });
  }

  @Get("prompts/:id/ratings")
  listRatings(@Param("id") id: string): Promise<PromptStudioRatingCounts> {
    return studio().listRatings(id);
  }

  @Get("completions/:id")
  getCompletion(@Param("id") id: string): Promise<PromptStudioCompletionView> {
    return studio().getCompletionView(id);
  }

  @Patch("completions/:id")
  patchCompletion(
    @Param("id") id: string,
    @Body() body: unknown
  ): Promise<PromptStudioCompletionView> {
    return studio().patchCompletion(id, body);
  }

  @Delete("completions/:id")
  @HttpCode(204)
  async deleteCompletion(@Param("id") id: string): Promise<void> {
    await studio().deleteCompletion(id);
  }

  @Delete("prompts/:id/completions")
  deletePromptCompletions(
    @Param("id") id: string
  ): Promise<PromptStudioDeletedCount> {
    return studio().deletePromptCompletions(id);
  }

  @Get("variants/:id/versions")
  listVariantVersions(
    @Param("id") id: string
  ): Promise<PromptStudioVariantVersion[]> {
    return studio().listVariantVersions(id);
  }

  @Post("completions/:id/cancel")
  @HttpCode(200)
  cancel(@Param("id") id: string): Promise<PromptStudioCompletionView> {
    return runs().cancel(id);
  }

  @Get("code-sandbox")
  codeSandbox(): PromptStudioCodeSandboxView {
    return codeRunner().isolation();
  }

  @Get("models/info")
  modelInfo(
    @Query("provider") provider: unknown,
    @Query("model") model: unknown
  ): Promise<PromptStudioModelInfo> {
    return studio().modelInfo(provider, model);
  }
}
