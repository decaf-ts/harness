/**
 * @module harness/tests/unit/structure/chat-plugin-structure.test
 * @summary The chat is the plugin `chat`: what the rest of the repository may name of it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const sources = (folder: string, pattern = /\.ts$/): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((file) => `${folder}/${file}`)
    .filter((file) => pattern.test(file) && !/node_modules|\/dist\/|\.d\.ts$/.test(file));

describe("chat plugin structure", () => {
  it("C2 src/ui/harness names no chat service nor chat screen class", () => {
    // The chat screen still sits here and leaves for the plugin in slice 3, which removes this exception.
    const files = sources("src/ui/harness").filter((file) => !file.includes("/workspaces/harness-workspace-chat/"));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => /AgentChatService|DcfAgentChatComponent/.test(read(file)))).toEqual([]);
  });

  it("C4 no file outside the chat imports the fallback pipe from it", () => {
    const files = ["src/ui/harness", "src/ui/files"].flatMap((folder) => sources(folder));
    const fromChat = /import\s*(type\s*)?\{[^}]*\bAgentTranslateFallbackPipe\b[^}]*\}\s*from\s*["'](@harness\/agent|(\.\.\/)+agent[^"']*|@decaf-ts\/harness-chat[^"']*)["']/;
    expect(files.filter((file) => fromChat.test(read(file)))).toEqual([]);
  });
});
