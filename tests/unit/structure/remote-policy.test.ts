/**
 * @module harness/tests/unit/structure/remote-policy.test
 * @summary Every write route of the server and of the plugins is listed as open or as only for
 * this computer (`@ComputerOnly()`), and the mark in the code agrees with the list (C44, door 6).
 *
 * A new route that writes and is in neither list fails this test: add `@ComputerOnly()` to it,
 * or add it to OPEN when an admitted device may call it.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const ROOTS = ["src/backend/server", "plugins"];

interface Route {
  readonly method: string;
  readonly path: string;
  readonly mark: "computer" | "terminal" | null;
  readonly file: string;
}

function filesOf(folder: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, folder), { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", "dist", "lib", "ui", "tests", "assets"].includes(entry.name)) continue;
      out.push(...filesOf(path));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") && !entry.name.endsWith(".spec.ts")) {
      out.push(path);
    }
  }
  return out;
}

function decorators(node: ts.HasDecorators): ts.Expression[] {
  return (ts.getDecorators(node) ?? []).map((decorator) => decorator.expression);
}

function callName(expr: ts.Expression): string {
  return ts.isCallExpression(expr) ? expr.expression.getText() : expr.getText();
}

function stringArgs(call: ts.CallExpression): string[] {
  const out: string[] = [];
  for (const arg of call.arguments) {
    if (ts.isStringLiteral(arg)) out.push(arg.text);
    else if (ts.isArrayLiteralExpression(arg)) {
      for (const el of arg.elements) if (ts.isStringLiteral(el)) out.push(el.text);
    }
  }
  return out;
}

function markOf(node: ts.Node): "computer" | "terminal" | null {
  for (const d of decorators(node)) {
    if (!ts.isCallExpression(d) || callName(d) !== "ComputerOnly") continue;
    const arg = d.arguments[0];
    if (arg && ts.isObjectLiteralExpression(arg)) {
      const unless = arg.properties.find(
        (prop): prop is ts.PropertyAssignment =>
          ts.isPropertyAssignment(prop) && prop.name.getText() === "unless"
      );
      if (unless && ts.isStringLiteral(unless.initializer) && unless.initializer.text === "terminal") {
        return "terminal";
      }
    }
    return "computer";
  }
  return null;
}

/**
 * The write routes of one source map: Nest controller routes and plain route descriptors
 * (`{ method, path, handler }`, `computerOnly: true`).
 */
function scanRoutes(files: ReadonlyMap<string, string>): Route[] {
  const routes = new Map<string, Route>();
  for (const [file, text] of files) {
    if (!text.includes("@Controller") && !text.includes("path:")) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node)) {
        const ctrl = decorators(node).find(
          (d): d is ts.CallExpression => ts.isCallExpression(d) && callName(d) === "Controller"
        );
        if (ctrl) {
          const prefix = stringArgs(ctrl)[0] ?? "";
          const classMark = markOf(node);
          for (const member of node.members) {
            if (!ts.isMethodDeclaration(member)) continue;
            for (const d of decorators(member)) {
              if (!ts.isCallExpression(d)) continue;
              const kind = callName(d);
              if (!["Post", "Put", "Patch", "Delete", "All"].includes(kind)) continue;
              const method = kind === "All" ? "ALL" : kind.toUpperCase();
              const paths = stringArgs(d);
              if (!paths.length) paths.push("");
              for (const sub of paths) {
                const path = "/" + [prefix, sub].flatMap((part) => part.split("/")).filter(Boolean).join("/");
                routes.set(`${method} ${path}`, { method, path, mark: markOf(member) ?? classMark, file });
              }
            }
          }
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        let method: string | undefined;
        let path: string | undefined;
        let computerOnly = false;
        for (const prop of node.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const name = prop.name.getText();
          if (name === "method" && ts.isStringLiteral(prop.initializer)) method = prop.initializer.text.toUpperCase();
          if (name === "path" && ts.isStringLiteral(prop.initializer)) path = prop.initializer.text;
          if (name === "computerOnly" && prop.initializer.kind === ts.SyntaxKind.TrueKeyword) computerOnly = true;
        }
        if (method && path && method !== "GET") {
          routes.set(`${method} ${path}`, {
            method,
            path,
            mark: computerOnly ? "computer" : null,
            file,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return [...routes.values()];
}

function repository(): Map<string, string> {
  const files = new Map<string, string>();
  for (const base of ROOTS) {
    for (const file of filesOf(base)) {
      files.set(relative(ROOT, join(ROOT, file)), readFileSync(join(ROOT, file), "utf8"));
    }
  }
  return files;
}

const COMPUTER_ONLY: readonly string[] = [
  "DELETE /browser/chrome/install", "DELETE /creator/requests/:id", "DELETE /credentials/:id",
  "DELETE /files/extras/:id", "DELETE /files/extras/:id/install", "DELETE /genui/engines/:id",
  "DELETE /genui/engines/:id/install", "DELETE /hooks/entries/:id", "DELETE /hooks/trust",
  "DELETE /integrations/:id", "DELETE /providers/:id", "DELETE /remote/devices",
  "DELETE /remote/devices/:id", "DELETE /skills/library/:dir", "DELETE /voice/models/:id",
  "DELETE /workspaces/:id", "PATCH /credentials/:id", "PATCH /integrations/:id",
  "POST /browser/chrome/install", "POST /browser/view/:viewId/:command", "POST /creator/lock",
  "POST /creator/requests", "POST /creator/requests/:id/apply", "POST /creator/requests/:id/approve",
  "POST /creator/requests/:id/build", "POST /creator/requests/:id/cancel", "POST /creator/requests/:id/plan",
  "POST /creator/requests/:id/rollback", "POST /creator/unlock", "POST /credentials",
  "POST /custom-commands/import/run", "POST /custom-commands/import/scan", "POST /files/extras/:id/install",
  "POST /genui/assets/:engine/ensure", "POST /genui/engines/:id/install", "POST /hooks/entries",
  "POST /hooks/entries/:id", "POST /hooks/import", "POST /hooks/settings",
  "POST /hooks/trust", "POST /host/directory/create", "POST /host/open",
  "POST /integrations", "POST /open-in-app/launch", "POST /open-in-app/launch-path",
  "POST /plugins/:id/config", "POST /plugins/:id/disable", "POST /plugins/:id/enable",
  "POST /projects/:projectId/credentials", "POST /projects/:projectId/integrations", "POST /providers",
  "POST /remote/requests/:id", "POST /remote/start", "POST /remote/stop",
  "POST /skills/library/consolidate", "POST /skills/library/import", "POST /skills/library/refresh",
  "POST /voice/gpu/disable", "POST /voice/gpu/enable", "POST /voice/health/:id/cancel",
  "POST /voice/health/:id/fix", "POST /voice/models/:id/cancel", "POST /voice/models/:id/install",
  "POST /webhooks/github/:segment", "POST /webhooks/settings", "POST /workspaces",
  "POST /workspaces/:id/order", "POST /workspaces/:workspaceId/credentials", "POST /workspaces/:workspaceId/integrations",
  "POST /workspaces/picker/create", "PUT /providers/:id", "PUT /providers/:id/settings",
  "PUT /remote/settings", "PUT /workspace-settings/pin",
];

const TERMINAL_UNLESS: readonly string[] = [
  "DELETE /terminal/pty/sessions/:id", "POST /jobs", "POST /jobs/:jobId/kill",
  "POST /terminal/live/:client/attach", "POST /terminal/live/:client/close", "POST /terminal/live/:client/input",
  "POST /terminal/live/:client/park", "POST /terminal/live/:client/pin", "POST /terminal/live/:client/resize",
  "POST /terminal/live/:client/skip-wait", "POST /terminal/live/:client/watch", "POST /terminal/pty/sessions",
  "POST /terminal/pty/sessions/:id/close", "POST /terminal/pty/sessions/:id/input", "POST /terminal/pty/sessions/:id/resize",
  "POST /terminal/pty/sessions/:id/signal",
];

const OPEN: readonly string[] = [
  "DELETE /agents/:id", "DELETE /attachments/:id", "DELETE /branding/:target",
  "DELETE /browser/sessions/:sessionId", "DELETE /cli/:id/profiles/:profile", "DELETE /custom-commands",
  "DELETE /dummy/notes/:id", "DELETE /evals/:id", "DELETE /hierarchies/:id",
  "DELETE /hierarchies/:id/nodes/:nodeId", "DELETE /projects/:id/workspaces", "DELETE /tasks/:id/route",
  "DELETE /workflows/:id", "DELETE /workspaces/:id/projects/:projectId", "DELETE /workspaces/:id/sessions/:sessionId",
  "PATCH /agents/:id", "PATCH /evals/:id", "PATCH /hierarchies/:id",
  "PATCH /hierarchies/:id/nodes/:nodeId", "PATCH /projects/:id", "PATCH /tasks/:id",
  "PATCH /workflows/:id", "PATCH /workspaces/:id", "POST /agents",
  "POST /agents/:id/publish", "POST /agents/:id/test", "POST /agents/runs",
  "POST /agents/runs/:runId/cancel", "POST /approvals/:id", "POST /approvals/session",
  "POST /attachments", "POST /board/intake/:sourceId", "POST /cli/:id/models",
  "POST /cli/:id/profiles", "POST /commands/:id/dispatch", "POST /custom-commands",
  "POST /custom-commands/expand", "POST /custom-commands/toggle", "POST /decide",
  "POST /dummy/notes", "POST /evals", "POST /evals/:id/run",
  "POST /evals/prompt/compare", "POST /files/open", "POST /genui/actions",
  "POST /graph/validate", "POST /hierarchies", "POST /hierarchies/:id/nodes",
  "POST /hierarchies/:id/nodes/reorder", "POST /inbox/:id/read", "POST /inbox/:id/unread",
  "POST /inbox/read-all", "POST /interactions/:id/answer", "POST /interactions/:id/cancel",
  "POST /memory/skills/merge", "POST /memory/skills/merge/preview", "POST /memory/skills/rename",
  "POST /memory/skills/rename/preview", "POST /projects", "POST /providers/:id/test",
  "POST /providers/:id/test-model", "POST /providers/models", "POST /runners/:id/register",
  "POST /sessions", "POST /sessions/:id/commands", "POST /sessions/:id/context",
  "POST /sessions/:id/feedback", "POST /sessions/:id/fork", "POST /sessions/:id/goal/clear",
  "POST /sessions/:id/goal/edit", "POST /sessions/:id/goal/pause", "POST /sessions/:id/goal/resume",
  "POST /sessions/:id/messages", "POST /sessions/:id/permission", "POST /sessions/:id/rewind",
  "POST /sessions/:id/settings", "POST /sessions/:id/tasks/:taskId/stop", "POST /sessions/:id/turns/current/cancel",
  "POST /skills/:name", "POST /subscribe", "POST /tasks",
  "POST /tasks/:id/decompose", "POST /tasks/:id/dependencies", "POST /tasks/:id/route",
  "POST /tasks/:id/transition", "POST /terminal/interactions/:id/answer", "POST /terminal/interactions/:id/cancel",
  "POST /voice/transcriptions", "POST /workflow/sessions/:sessionId/checkpoint/observe", "POST /workflow/sessions/:sessionId/checkpoint/reset",
  "POST /workflow/sessions/:sessionId/poteto", "POST /workflows", "POST /workflows/:id/publish",
  "POST /workflows/:id/run", "POST /workflows/:id/validate", "POST /workflows/runs/:runId/cancel",
  "POST /workflows/runs/:runId/resume", "POST /workflows/validate", "POST /workspace-settings/pin/check",
  "POST /workspaces/:id/index", "POST /workspaces/:id/projects", "POST /workspaces/:id/select",
  "POST /workspaces/:id/sessions", "POST /workspaces/:id/sessions/:sessionId/order", "POST /workspaces/:id/sessions/archive",
  "POST /workspaces/:workspaceId/files/create", "POST /workspaces/:workspaceId/files/delete", "POST /workspaces/:workspaceId/files/preview",
  "POST /workspaces/:workspaceId/files/rename", "POST /workspaces/:workspaceId/files/upload", "POST /workspaces/:workspaceId/git/cherry-pick",
  "POST /workspaces/:workspaceId/git/commit", "POST /workspaces/:workspaceId/git/create-branch", "POST /workspaces/:workspaceId/git/discard",
  "POST /workspaces/:workspaceId/git/pull-request", "POST /workspaces/:workspaceId/git/pull-request/suggest", "POST /workspaces/:workspaceId/git/redaction",
  "POST /workspaces/:workspaceId/git/revert", "POST /workspaces/:workspaceId/git/stage", "POST /workspaces/:workspaceId/git/suggest",
  "POST /workspaces/:workspaceId/git/switch", "POST /workspaces/:workspaceId/git/unstage", "POST /workspaces/:workspaceId/git/worktree-add",
  "POST /workspaces/:workspaceId/git/worktree-remove", "POST /workspaces/sessions/:sessionId/archive", "POST /workspaces/sessions/:sessionId/pin",
  "POST /workspaces/sessions/:sessionId/unarchive", "POST /workspaces/sessions/:sessionId/unpin", "PUT /ai/budget",
  "PUT /ai/routing", "PUT /branding/:target", "PUT /browser/settings",
  "PUT /cli/:id", "PUT /cli/:id/profiles/:profile", "PUT /custom-commands",
  "PUT /dummy/settings", "PUT /evals/:id/cases", "PUT /files/sessions/:sessionId/quotes",
  "PUT /files/settings", "PUT /general-settings", "PUT /genui/settings",
  "PUT /git/settings", "PUT /memory/settings", "PUT /modlens/settings",
  "PUT /projects/:id/workspaces", "PUT /providers/default", "PUT /runners/:id/assignment",
  "PUT /settings", "PUT /side-panel/settings", "PUT /terminal/settings",
  "PUT /voice/settings", "PUT /workflow/roles/:role", "PUT /workflow/settings",
  "PUT /workspace-settings", "PUT /workspaces/:workspaceId/files/content",
];

describe("remote policy: every write route is classified", () => {
  it("C44 every write route is open or marked computer only, and the mark agrees", () => {
    const routes = scanRoutes(repository());
    expect(routes.length).toBeGreaterThan(200);
    const problems: string[] = [];
    const byKey = new Map(routes.map((route) => [`${route.method} ${route.path}`, route]));
    for (const route of routes) {
      const key = `${route.method} ${route.path}`;
      const inComputer = COMPUTER_ONLY.includes(key);
      const inTerminal = TERMINAL_UNLESS.includes(key);
      const inOpen = OPEN.includes(key);
      const listed = [inComputer, inTerminal, inOpen].filter(Boolean).length;
      if (listed === 0) problems.push(`${key}: not in any list (${route.file})`);
      else if (listed > 1) problems.push(`${key}: in more than one list`);
      else if (inComputer && route.mark !== "computer") problems.push(`${key}: listed computer only, code mark is ${route.mark ?? "missing"}`);
      else if (inTerminal && route.mark !== "terminal") problems.push(`${key}: listed terminal unless, code mark is ${route.mark ?? "missing"}`);
      else if (inOpen && route.mark !== null) problems.push(`${key}: listed open, code marks it ${route.mark}`);
    }
    for (const key of [...COMPUTER_ONLY, ...TERMINAL_UNLESS, ...OPEN]) {
      if (!byKey.has(key)) problems.push(`${key}: listed but no such write route exists`);
    }
    expect(problems).toEqual([]);
  });

  it("refuses a new write route that is in neither list", () => {
    const source = `
      @Controller("fresh")
      export class FreshController {
        @Post("thing")
        create() {}
        @Get("read")
        read() {}
      }`;
    const routes = scanRoutes(new Map([["plugins/fresh/src/backend/fresh.controller.ts", source]]));
    expect(routes).toEqual([
      { method: "POST", path: "/fresh/thing", mark: null, file: "plugins/fresh/src/backend/fresh.controller.ts" },
    ]);
    const key = `${routes[0].method} ${routes[0].path}`;
    expect(COMPUTER_ONLY.includes(key) || TERMINAL_UNLESS.includes(key) || OPEN.includes(key)).toBe(false);
  });
});
