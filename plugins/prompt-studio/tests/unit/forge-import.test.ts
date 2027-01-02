/**
 * @module harness-prompt-studio/tests/unit/forge-import
 * @summary Unit proofs of the Forge export converter (AC 24): HTML content becomes plain text
 * without being rendered, variables become `{{name}}`, blocks, datasets and options map to the
 * project file and what the model cannot hold is reported as notices.
 */
import { describe, expect, it } from "vitest";
import {
  convertForgeProject,
  forgeHtmlToText,
  isForgeExport,
} from "../../src/backend/services/forgeFile.js";
import { PromptStudioUnprocessableError } from "../../src/shared/errors.js";
import { validateProjectFile } from "../../src/backend/services/projectFile.js";

/** Small synthetic Forge export with the schema of export version 4. */
function forgeExport(): any {
  return {
    info: { createdAt: "2027-01-02T14:38:10.709Z", appVersion: "0.18.0", exportVersion: 4 },
    data: {
      prompts: {
        promptList: [
          {
            id: "prompt-1",
            name: "Probe One",
            model: "gpt-4o",
            options: {
              maxTokens: 256,
              temperature: 1,
              topP: 1,
              frequencyPenalty: 0,
              presencePenalty: 0,
              stopSequences: ["ONE", "TWO", "THREE", "FOUR", "FIVE"],
              topK: 40,
            },
            systemBlocks: [
              {
                id: "sys-block",
                type: "text",
                actor: "system",
                optionSet: {
                  id: "sys-options",
                  items: [
                    {
                      id: "sys-var",
                      version: 1,
                      name: "1",
                      content: '<p>You assist <variable id="var-global"></variable>. &amp; more</p>',
                      tokenCount: 5,
                      executed: false,
                      variables: [],
                    },
                  ],
                  itemCounter: 1,
                },
                activeOptionId: "sys-var",
                expanded: true,
                active: true,
              },
            ],
            blocks: [
              {
                id: "text-block",
                type: "text",
                actor: "user",
                name: "Greeting",
                optionSet: {
                  id: "text-options",
                  items: [
                    {
                      id: "variant-a",
                      version: 1,
                      name: "1",
                      content: '<p>Hello <variable id="var-local"></variable>!</p>',
                      tokenCount: 4,
                      executed: false,
                      variables: ["var-local"],
                    },
                    {
                      id: "variant-b",
                      version: 1,
                      name: "2",
                      content:
                        '<p>Hi <variable id="var-local"></variable> &mdash; <b>order</b> <variable id="var-unknown"></variable></p>',
                      tokenCount: 6,
                      executed: false,
                      variables: ["var-local"],
                    },
                  ],
                  itemCounter: 2,
                },
                activeOptionId: "variant-b",
                expanded: true,
                active: true,
              },
              {
                id: "disabled-block",
                type: "text",
                actor: "user",
                optionSet: {
                  id: "disabled-options",
                  items: [
                    {
                      id: "disabled-variant",
                      version: 1,
                      name: "1",
                      content: "<p>Not sent</p>",
                      tokenCount: 2,
                      executed: false,
                      variables: [],
                    },
                  ],
                  itemCounter: 1,
                },
                activeOptionId: "disabled-variant",
                expanded: true,
                active: false,
              },
              {
                id: "data-block",
                type: "data",
                actor: "user",
                name: "Rows",
                optionSet: {
                  id: "dataset-1",
                  name: "Rows",
                  description: "<p>Snapshot description</p>",
                  items: [
                    {
                      id: "item-1",
                      version: 1,
                      content: "<p>row-one</p>",
                      tokenCount: 2,
                      executed: false,
                      active: true,
                      expanded: true,
                    },
                    {
                      id: "item-2",
                      version: 1,
                      content: "<p>row-two &amp; more</p>",
                      tokenCount: 4,
                      executed: false,
                      active: false,
                      expanded: true,
                    },
                  ],
                },
                activeOptionId: "item-1",
                expanded: true,
                active: true,
              },
              {
                id: "snapshot-block",
                type: "data",
                actor: "user",
                name: "Snapshot only",
                optionSet: {
                  id: "dataset-snapshot",
                  name: "Snapshot only dataset",
                  items: [
                    {
                      id: "item-9",
                      version: 1,
                      content: "<p>snapshot row</p>",
                      tokenCount: 2,
                      executed: false,
                      active: true,
                      expanded: true,
                    },
                  ],
                },
                activeOptionId: "missing-item",
                expanded: true,
                active: true,
              },
            ],
            outputs: ["output-1"],
            variables: ["var-local"],
            totalPromptExecutions: 0,
            totalTokensGenerated: 0,
            totalExecutionCost: 0,
          },
        ],
      },
      variables: {
        variableList: [
          {
            id: "var-local",
            prompt: "prompt-1",
            fragment: "variant-a",
            name: "customer_name",
            value: "Ada Lovelace",
          },
          { id: "var-global", name: "company_name", value: "Acme Robotics" },
          { id: "var-bad", name: "bad-name", value: "x" },
        ],
      },
      datasets: {
        datasetList: [
          {
            id: "dataset-1",
            name: "Rows",
            description: "<p>Rows description</p>",
            prefix: "<p>[</p>",
            suffix: "<p>]</p>",
            items: [
              {
                id: "item-1",
                version: 1,
                content: "<p>row-one</p>",
                tokenCount: 2,
                executed: false,
                active: true,
                expanded: true,
              },
              {
                id: "item-2",
                version: 1,
                name: "Second",
                content: "<p>row-two &amp; more</p>",
                tokenCount: 4,
                executed: false,
                active: false,
                expanded: true,
              },
            ],
          },
        ],
      },
      outputs: {
        outputList: [{ id: "output-1" }, { id: "output-2" }],
      },
    },
  };
}

describe("Forge export conversion", () => {
  it("[C59] converts HTML content to plain text with variables as {{name}} and never renders it", () => {
    const resolve = (id: string): string => (id === "v" ? "{{name}}" : "");
    expect(forgeHtmlToText("<p>Hello <variable id=\"v\"></variable>!</p>", resolve)).toBe(
      "Hello {{name}}!"
    );
    expect(
      forgeHtmlToText(
        '<script>alert(1)</script><!-- note --><p>a &amp; b</p><p>x&lt;tag&gt; y &#39;z&#39;</p>',
        resolve
      )
    ).toBe("a & b\nx<tag> y 'z'");
    expect(forgeHtmlToText("<p>line<br/>break</p>", resolve)).toBe("line\nbreak");
  });

  it("[C59] converts prompts, datasets and variables into a valid project file with notices", () => {
    const input = forgeExport();
    expect(isForgeExport(input)).toBe(true);
    expect(isForgeExport({ format: "prompt-studio", version: 1 })).toBe(false);
    const { file, notices } = convertForgeProject(input);
    // The converted file passes the same whole-file validation as a native project file.
    const validated = validateProjectFile(file);
    expect(validated.prompts).toHaveLength(1);
    expect(file.variables).toEqual({ company_name: "Acme Robotics" });
    expect(file.datasets.map((dataset) => dataset.id)).toEqual([
      "dataset-1",
      "dataset-snapshot",
    ]);
    expect(file.datasets[0]).toMatchObject({ name: "Rows", prefix: "[", suffix: "]" });
    expect(file.datasets[0].items.map((item) => item.versions[0].body)).toEqual([
      "row-one",
      "row-two & more",
    ]);

    const prompt = file.prompts[0];
    expect(prompt).toMatchObject({ name: "Probe One", model: "gpt-4o" });
    expect(prompt.params).toEqual({
      maxTokens: 256,
      temperature: 1,
      topP: 1,
      frequencyPenalty: 0,
      presencePenalty: 0,
      stop: ["ONE", "TWO", "THREE", "FOUR"],
    });
    expect(prompt.variables).toEqual({ customer_name: "Ada Lovelace" });
    expect(prompt.texts).toEqual({
      "sys-var": "You assist {{company_name}}. & more",
      "variant-a": "Hello {{customer_name}}!",
      "variant-b": "Hi {{customer_name}} — order",
      "disabled-variant": "Not sent",
    });
    const messages = prompt.messages as any[];
    expect(messages.map((message) => message.role)).toEqual(["system", "user"]);
    expect(messages[0].blocks.map((block: any) => block.kind)).toEqual(["text"]);
    expect(messages[1].blocks.map((block: any) => block.kind)).toEqual([
      "text",
      "text",
      "data",
      "data",
    ]);
    expect(messages[1].blocks[0]).toMatchObject({ activeId: "variant-b", muted: false, name: "Greeting" });
    expect(messages[1].blocks[1]).toMatchObject({ muted: true });
    expect(messages[1].blocks[2]).toMatchObject({
      kind: "data",
      datasetId: "dataset-1",
      activeId: "item-1",
    });
    expect(messages[1].blocks[3]).toMatchObject({
      kind: "data",
      datasetId: "dataset-snapshot",
      activeId: "item-9",
    });

    expect(notices).toEqual(
      expect.arrayContaining([
        { code: "outputsSkipped", count: 2 },
        { code: "unsupportedOption", name: "topK" },
        { code: "stopTruncated", count: 1 },
        { code: "datasetDescription", name: "Rows" },
        { code: "inactiveDatasetItem", name: "Second" },
        { code: "unsupportedVariable", name: "bad-name" },
        { code: "unknownVariable", name: "var-unknown" },
        { code: "activeFallback", name: "Snapshot only" },
      ])
    );
  });

  it("[C59] refuses an invalid Forge export with 422-family errors", () => {
    const invalid = (mutate: (value: any) => void): void => {
      const value = forgeExport();
      mutate(value);
      expect(() => convertForgeProject(value)).toThrow(PromptStudioUnprocessableError);
    };
    expect(() => convertForgeProject(null)).toThrow(PromptStudioUnprocessableError);
    expect(() => convertForgeProject([])).toThrow(PromptStudioUnprocessableError);
    invalid((value) => (value.info.exportVersion = 3));
    invalid((value) => delete value.data.prompts.promptList);
    invalid((value) => (value.data.prompts.promptList[0].blocks[0].optionSet.items = []));
    invalid((value) => delete value.data.variables.variableList[0].fragment);
    invalid((value) => (value.data.prompts.promptList[0].blocks[1].type = "image"));
    invalid((value) => {
      value.data.prompts.promptList[0].blocks[0].optionSet.items[1].id = "variant-a";
    });
  });
});
