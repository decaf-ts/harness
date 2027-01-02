/**
 * @module harness-prompt-studio/tests/unit/export
 * @summary Unit proofs of the Prompt Studio spreadsheet writer and formula neutralisation [C19],
 * [C26], [41].
 */
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  neutralizeSpreadsheetCell,
  promptStudioCsv,
  promptStudioWorksheetXml,
  promptStudioXlsxParts,
  type PromptStudioSpreadsheetRow,
} from "../../src/shared/spreadsheet.js";
import { buildPromptStudioXlsx } from "../../src/backend/services/xlsx.js";

/** Prompt export rows: headers, string cells and a numeric version cell. */
const PROMPT_ROWS: PromptStudioSpreadsheetRow[] = [
  ["role", "blockId", "blockName", "kind", "version", "text"],
  ["user", "block-1", "Block#1", "text", 2, "Hello = world"],
];

/** Completions export rows: string outputs, a numeric token count and a formula-like output. */
const COMPLETION_ROWS: PromptStudioSpreadsheetRow[] = [
  ["model", "inputTokens", "output"],
  ["mock-model", 120, "=SUM(A1:A2)"],
  ["mock-model", 0, "plain answer"],
];

function unzipped(bytes: Uint8Array): Record<string, string> {
  const files = unzipSync(bytes);
  const out: Record<string, string> = {};
  for (const [path, data] of Object.entries(files)) out[path] = strFromU8(data);
  return out;
}

describe("Prompt Studio export units", () => {
  it("[C19] the prompt export sheet is minimal XLSX XML zipped with fflate: strings are text cells and numbers numeric cells", async () => {
    const bytes = await buildPromptStudioXlsx(PROMPT_ROWS, "Prompt");
    const files = unzipped(bytes);
    expect(Object.keys(files).sort()).toEqual(
      [
        "[Content_Types].xml",
        "_rels/.rels",
        "xl/_rels/workbook.xml.rels",
        "xl/workbook.xml",
        "xl/worksheets/sheet1.xml",
      ].sort()
    );
    expect(files["xl/workbook.xml"]).toContain('name="Prompt"');
    const sheet = files["xl/worksheets/sheet1.xml"];
    // Rows are present with their coordinates.
    expect(sheet).toContain('<row r="1">');
    expect(sheet).toContain('<row r="2">');
    expect(sheet).toContain("block-1");
    expect(sheet).toContain("Hello = world");
    // String cells are text cells (inlineStr); the numeric version cell is a numeric cell.
    expect(sheet).toMatch(/<c r="A2" t="inlineStr"><is><t xml:space="preserve">user<\/t><\/is><\/c>/);
    expect(sheet).toContain('<c r="E2"><v>2</v></c>');
    expect(sheet).not.toContain('<c r="E2" t="');
  });

  it("[C26] the completions export sheet uses the same minimal writer: strings are text cells and numbers numeric cells", async () => {
    const bytes = await buildPromptStudioXlsx(COMPLETION_ROWS, "Completions");
    const files = unzipped(bytes);
    expect(files["xl/workbook.xml"]).toContain('name="Completions"');
    const sheet = files["xl/worksheets/sheet1.xml"];
    expect(sheet).toContain('<c r="B2"><v>120</v></c>');
    expect(sheet).toContain('<c r="B3"><v>0</v></c>');
    expect(sheet).toContain(
      '<c r="C3" t="inlineStr"><is><t xml:space="preserve">plain answer</t></is></c>'
    );
    // The formula-like output is neutralised and stays a text cell.
    expect(sheet).toContain(
      '<c r="C2" t="inlineStr"><is><t xml:space="preserve">\'=SUM(A1:A2)</t></is></c>'
    );
  });

  it("[C41] CSV and XLSX cells starting with =, +, -, @, a tab or a carriage return get a leading quote; others stay unchanged", async () => {
    const prefixes = ["=", "+", "-", "@", "\t", "\r"];
    for (const prefix of prefixes) {
      const dangerous = `${prefix}1+1`;
      expect(neutralizeSpreadsheetCell(dangerous), JSON.stringify(dangerous)).toBe(
        `'${dangerous}`
      );
    }
    expect(neutralizeSpreadsheetCell("plain text")).toBe("plain text");
    expect(neutralizeSpreadsheetCell("a=b")).toBe("a=b");
    expect(neutralizeSpreadsheetCell("  indented")).toBe("  indented");
    expect(neutralizeSpreadsheetCell("")).toBe("");

    const rows: PromptStudioSpreadsheetRow[] = [
      ...prefixes.map((prefix, index) => [`cell ${index}`, `${prefix}value`]),
      ["safe", "unchanged"],
    ];
    const csv = promptStudioCsv([["header", "value"], ...rows]);
    for (const prefix of prefixes) {
      expect(csv).toContain(`'${prefix}value`);
    }
    expect(csv).toContain("safe,unchanged");

    const sheet = promptStudioWorksheetXml(rows);
    for (const prefix of prefixes) {
      expect(sheet).toContain(`'${prefix}value`);
    }
    expect(sheet).toContain(">unchanged<");
    expect(sheet).not.toContain(">'unchanged<");
  });

  it("escapes XML characters in the sheet parts", () => {
    const parts = promptStudioXlsxParts([["<tag>", "a & b"]], "Prompt");
    const sheet = parts["xl/worksheets/sheet1.xml"];
    expect(sheet).toContain("&lt;tag&gt;");
    expect(sheet).toContain("a &amp; b");
  });
});
