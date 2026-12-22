"""Structure gate of commands-parity. Usage: structure.py api|client (from the repository root)."""
import json
import pathlib
import re
import sys

UI = "src/ui/agent/components"


def component(name):
    return {f"{name}.component.{ext}" for ext in ("html", "scss", "spec.ts", "ts")} | {"README.md", "theme.ts"}


EXACT = {
    "api": {
        "src/shared/commands": {"builtin.ts", "index.ts", "parse-command.ts", "types.ts"},
        "src/plugins/commands": {
            "CommandRegistry.ts", "errors.ts", "index.ts", "types.ts",
            "handlers/goal.command.ts", "handlers/session.commands.ts",
        },
    },
    "client": {
        f"{UI}/chat-slash-commands": component("chat-slash-commands") | {"command-menu.ts", "command-menu.spec.ts"},
        f"{UI}/harness-command-popup-select": component("harness-command-popup-select"),
        f"{UI}/harness-feedback-dialog": component("harness-feedback-dialog"),
        f"{UI}/harness-command-claim-chip": component("harness-command-claim-chip"),
    },
}
PRESENT = {
    "api": [
        "src/plugins/builtin/commands.bundle.ts",
        "src/core/session/feedback.ts",
        "src/server/services/SessionExportService.ts",
        "tests/unit/shared/commands/parse-command.test.ts",
        "tests/unit/core/session/command-projection.test.ts",
        "tests/unit/plugins/builtin/commands-bundle.test.ts",
        "tests/integration/server/session-commands.test.ts",
        "tests/integration/server/session-export.test.ts",
        "tests/integration/server/session-feedback.test.ts",
    ],
    "client": [
        "src/ui/agent/services/harness-command-directory.service.ts",
        "src/ui/agent/services/harness-command-directory.service.spec.ts",
        "src/frontend/src/app/transport/harness-agent-command.transport.ts",
        "src/frontend/src/app/transport/harness-agent-command.transport.spec.ts",
    ],
}
NEW_COMPONENTS = {
    "harness-command-popup-select": "HarnessCommandPopupSelect",
    "harness-feedback-dialog": "HarnessFeedbackDialog",
    "harness-command-claim-chip": "HarnessCommandClaimChip",
}
BANNED = re.compile(
    r"\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|src/frontend|@decaf-ts/for-angular/(?:agent|harness-ui)"
    r"|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\("
)


def read(path):
    file = pathlib.Path(path)
    return file.read_text() if file.is_file() else ""


def need(problems, path, *texts):
    content = read(path)
    problems += [f"{path}: missing {text!r}" for text in texts if text not in content]


def check(group):
    problems = []
    for folder, want in EXACT[group].items():
        root = pathlib.Path(folder)
        got = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
        problems += [f"{folder}: missing {name}" for name in sorted(want - got)]
        problems += [f"{folder}: extra {name}" for name in sorted(got - want)]
    problems += [f"missing {path}" for path in PRESENT[group] if not pathlib.Path(path).is_file()]
    if group == "api":
        need(problems, "src/shared/index.ts", "./commands")
        need(problems, "src/plugins/builtin/profiles.ts", "commands.bundle")
        manifest = json.loads(read("package.json"))
        if "fflate" not in manifest.get("peerDependencies", {}):
            problems.append("package.json: fflate is not in peerDependencies")
        if manifest.get("peerDependenciesMeta", {}).get("fflate", {}).get("optional") is not True:
            problems.append("package.json: fflate is not marked optional in peerDependenciesMeta")
        if "fflate" not in manifest.get("devDependencies", {}):
            problems.append("package.json: fflate is not in devDependencies")
        if "fflate" in manifest.get("dependencies", {}):
            problems.append("package.json: fflate must not be in dependencies")
        return problems
    for name, base in NEW_COMPONENTS.items():
        need(problems, f"{UI}/{name}/{name}.component.ts", f"export class Dcf{base}Component", f"ngx-decaf-{name}",
             "@Dynamic()", "ChangeDetectionStrategy.OnPush", "templateUrl:", "styleUrl:")
        theme = base[0].lower() + base[1:] + "Theme"
        need(problems, f"{UI}/{name}/theme.ts", f"export interface I{base}Theme", f"export const {theme}",
             f"as const satisfies I{base}Theme")
        need(problems, "src/ui/agent/index.ts", f"./components/{name}/{name}.component'")
    need(problems, "src/ui/agent/index.ts", "./services/harness-command-directory.service'")
    need(problems, "src/ui/agent/services/harness-command-directory.service.ts",
         "export class DcfHarnessCommandDirectoryService")
    need(problems, "src/ui/agent/tokens/agent-chat.tokens.ts", "AGENT_COMMAND_TRANSPORT", "AgentCommandTransport")
    need(problems, "src/frontend/src/app/app.config.ts", "AGENT_COMMAND_TRANSPORT")
    files = [p for folder in EXACT["client"] for p in pathlib.Path(folder).rglob("*")]
    files.append(pathlib.Path("src/ui/agent/services/harness-command-directory.service.ts"))
    for file in files:
        if file.is_file() and file.suffix in (".ts", ".html", ".scss") and not file.name.endswith(".spec.ts"):
            found = BANNED.search(file.read_text())
            if found:
                problems.append(f"{file}: not allowed {found.group(0)!r}")
    return problems


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in EXACT:
        sys.exit(__doc__)
    found = check(sys.argv[1])
    sys.exit("STRUCTURE MISMATCH\n" + "\n".join(found) if found else 0)
