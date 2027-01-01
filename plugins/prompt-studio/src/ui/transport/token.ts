/**
 * @module harness-prompt-studio/ui/transport/token
 * @description How the Prompt Studio screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { PromptStudioClient, type PromptStudioTransport } from "./client";

/**
 * @description The transport of the Prompt Studio screen
 * @summary The client on the address and token the application gives to the harness components;
 * provide another one to replace it.
 * @const PROMPT_STUDIO_TRANSPORT
 */
export const PROMPT_STUDIO_TRANSPORT = new InjectionToken<PromptStudioTransport>(
  "PROMPT_STUDIO_TRANSPORT",
  {
    providedIn: "root",
    factory: () =>
      new PromptStudioClient(
        inject(HARNESS_UI_API_BASE),
        inject(HARNESS_UI_API_TOKEN, { optional: true })?.()
      ),
  }
);
