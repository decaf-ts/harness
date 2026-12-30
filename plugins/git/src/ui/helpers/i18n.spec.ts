import en from "../i18n/en.json";
import pt from "../i18n/pt.json";

function flatten(value: unknown, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (entry && typeof entry === "object" && !Array.isArray(entry)) Object.assign(result, flatten(entry, path));
    else result[path] = String(entry);
  }
  return result;
}

describe("git plugin texts", () => {
  it("[GP-C46] en.json and pt.json hold the same keys and no value names another product", () => {
    const english = flatten(en);
    const portuguese = flatten(pt);
    expect(Object.keys(english).sort()).toEqual(Object.keys(portuguese).sort());
    expect(Object.keys(english).length).toBeGreaterThan(100);
    const forbidden = /(claude|codex|chatgpt|copilot|deepseek|openai|gitkraken|sourcetree|tower|smartgit|visual studio code|vscode)/i;
    for (const [language, texts] of [["en", english], ["pt", portuguese]] as const) {
      for (const [key, value] of Object.entries(texts)) {
        expect({ language, key, namesProduct: forbidden.test(value) }).toEqual({ language, key, namesProduct: false });
      }
    }
  });
});
