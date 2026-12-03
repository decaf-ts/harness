/**
 * Fail-closed capture readiness (SAA-2188 grade).
 *
 * A fixed settle window is not evidence that a widget finished rendering: a
 * slow route can outlive it and be photographed as a spinner or a
 * "Loading …" placeholder. Before every parity screenshot the capture spec must
 * prove that the page (a) has no visible loading/progress element, (b) shows no
 * loading/error marker text, and (c) has rendered its expected content.
 */
import type { Locator, Page } from "@playwright/test";

export const NOT_READY_TEXT =
  /(Waiting on |(?<!\.)\b[Ll]oading\b|Loading\.\.\.|Query timeout|timed out|An error occurred|Error loading|Something went wrong|No results were returned|No data available|Failed to load|Cannot load)/i;

export const LOADING_SELECTOR = [
  "[role='progressbar']",
  "[aria-busy='true']",
  ".loading",
  ".loading-indicator",
  "ngx-decaf-loader",
  "ion-spinner",
  "[data-test='loading']",
].join(", ");

export interface ReadinessOptions {
  /** Human label used in error messages (usually the screenshot id). */
  label: string;
  /** Selector that must resolve at least once when the surface is rendered. */
  selector?: string;
  /** Minimum visible body text (default 10). */
  minTextLength?: number;
  /** Poll deadline (default 60s). */
  timeoutMs?: number;
}

async function visibleLoadingIndicators(page: Page): Promise<string[]> {
  return page
    .locator(LOADING_SELECTOR)
    .evaluateAll((elements) =>
      elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);
          return (
            rect.width > 1 &&
            rect.height > 1 &&
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity || "1") > 0
          );
        })
        .map((element) => element.className || element.tagName)
    )
    .catch(() => [] as string[]);
}

/** Assert no visible loading/progress element anywhere on the page. */
export async function assertNoLoadingIndicators(page: Page, label: string): Promise<void> {
  const visible = await visibleLoadingIndicators(page);
  if (visible.length) {
    throw new Error(`${label}: visible loading indicator(s) before capture: ${visible.join(", ")}`);
  }
}

/**
 * Fail-closed readiness: polls until the page shows rendered content with no
 * loading/error marker and no visible spinner. Throws at the deadline; it never
 * falls through to a screenshot.
 */
export async function assertPageReady(
  page: Page,
  options: ReadinessOptions
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const minTextLength = options.minTextLength ?? 10;
  const deadline = Date.now() + timeoutMs;
  let lastFailure = "page body is empty";

  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const forbidden =
        /(Waiting on |(?<!\.)\b[Ll]oading\b|Loading\.\.\.|Query timeout|timed out|An error occurred|Error loading|Something went wrong|No results were returned|No data available|Failed to load|Cannot load)/i;
      const text = (document.body.innerText ?? "").replace(/\s+/g, " ").trim();
      const loading = Array.from(
        document.querySelectorAll(
          "[role='progressbar'], [aria-busy='true'], .loading, .loading-indicator, ngx-decaf-loader, ion-spinner, [data-test='loading']"
        )
      ).some((element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return (
          rect.width > 1 &&
          rect.height > 1 &&
          style.display !== "none" &&
          style.visibility !== "hidden"
        );
      });
      return {
        text,
        marker: text.match(forbidden)?.[0],
        loading,
        bootError: document.body.getAttribute("data-boot-error"),
      };
    });

    const reasons: string[] = [];
    if (state.bootError) reasons.push(`data-boot-error: ${state.bootError}`);
    if (state.marker) {
      reasons.push(`loading/error marker "${state.marker}" visible; text: "${state.text.slice(0, 200)}"`);
    }
    if (state.loading) reasons.push("loading/progress element visible");
    if (state.text.length < minTextLength) reasons.push(`body text too short (${state.text.length})`);
    if (options.selector && (await page.locator(options.selector).count()) === 0) {
      reasons.push(`no match for ${options.selector}`);
    }
    if (!reasons.length) return state.text;
    lastFailure = reasons.join("; ");
    await page.waitForTimeout(250);
  }

  throw new Error(`${options.label}: not ready before capture: ${lastFailure}`);
}

/** Read the visible text of an element for the manifest marker scan. */
export async function captureRenderedText(locator: Locator, maxLength = 800): Promise<string> {
  const text = await locator.innerText().catch(() => "");
  return text.replace(/\s+/g, " ").trim().slice(0, maxLength);
}
