"""Structure check of hooks-parity (C36, C37). Run from the repository root:
python3 workdocs/ai/specs/features/hooks-parity/evidence/check_structure.py tree|conventions
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[6]


def ui(name, client):
    folder = f"ui/components/harness-{name}-settings"
    file = f"{folder}/harness-{name}-settings.component"
    return [
        f"{folder}/README.md", f"{folder}/theme.ts",
        f"{file}.html", f"{file}.scss", f"{file}.spec.ts", f"{file}.ts",
        "ui/public-api.ts",
        f"ui/transport/{client}.client.spec.ts", f"ui/transport/{client}.client.ts", f"ui/transport/{client}.transport.ts",
    ]


TREE = {
    "hooks": ui("hooks", "hooks-settings") + [
        "index.ts",
        "shared/contracts.ts", "shared/errors.ts", "shared/index.ts", "shared/settings.ts",
        "shared/protocol/codec.ts", "shared/protocol/matcher.ts", "shared/protocol/merge.ts",
        "shared/protocol/parse.ts", "shared/protocol/substitute.ts", "shared/protocol/tool-names.ts",
        "backend/bundle.ts", "backend/index.ts",
        "backend/http/HooksController.ts", "backend/http/local-access.ts",
        "backend/services/HookBridgeService.ts", "backend/services/HookTrustStore.ts",
        "backend/sources/load-sources.ts", "backend/runner/env.ts", "backend/runner/run-hook.ts",
    ],
    "webhook": ui("webhook", "webhook-settings") + [
        "index.ts",
        "shared/contracts.ts", "shared/errors.ts", "shared/index.ts", "shared/settings.ts",
        "backend/bundle.ts", "backend/index.ts",
        "backend/github/GithubWebhookController.ts", "backend/github/signature.ts",
        "backend/http/WebhookSettingsController.ts", "backend/http/local-access.ts",
        "backend/services/WebhookRuntimeService.ts",
    ],
}
NAMES = {"hooks": "DcfHarnessHooksSettingsComponent", "webhook": "DcfHarnessWebhookSettingsComponent"}
SETTINGS = {"hooks": "hooks", "webhook": "webhooks"}
FORBIDDEN = re.compile(
    r"\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|src/frontend|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\(|from ['\"][./]*(?:\.\./)+backend")


def read(path):
    file = ROOT / path
    return file.read_text() if file.is_file() else ""


def tree():
    bad = []
    for plugin, files in TREE.items():
        src = ROOT / "plugins" / plugin / "src"
        got = {p.relative_to(src).as_posix() for p in src.rglob("*") if p.is_file()}
        missing, extra = sorted(set(files) - got), sorted(got - set(files))
        if missing or extra:
            bad.append(f"STRUCTURE MISMATCH plugins/{plugin}/src missing={missing} extra={extra}")
    return bad


def keys(node, prefix=""):
    if not isinstance(node, dict):
        return {prefix}
    return set().union(*(keys(value, f"{prefix}.{key}") for key, value in node.items())) if node else set()


def conventions():
    bad = []
    front = "src/frontend"
    for plugin, cls in NAMES.items():
        name = f"harness-{plugin}-settings"
        base = f"plugins/{plugin}/src/ui/components/{name}"
        need = {
            f"{base}/{name}.component.ts": [f"export class {cls}", f"ngx-decaf-{name}", "@Dynamic()",
                                            "ChangeDetectionStrategy.OnPush", "templateUrl:", "styleUrl:"],
            f"{base}/theme.ts": ["export interface I", "as const satisfies I"],
            f"plugins/{plugin}/src/ui/public-api.ts": [cls],
            f"{front}/tsconfig.json": [f"@decaf-ts/harness-{plugin}/ui", f"plugins/{plugin}/src/ui/public-api.ts"],
            f"{front}/tsconfig.spec.json": [f"plugins/{plugin}/src/ui/public-api.ts", f"plugins/{plugin}/src/ui/**/*.spec.ts"],
            f"{front}/src/app/plugins/tsconfig.browser-app.json": [f"plugins/{plugin}/src/ui/public-api.ts", f"plugins/{plugin}/src/ui/**/*.ts",
                                                                  f"plugins/{plugin}/src/shared/**/*.ts", f"plugins/{plugin}/src/ui/**/*.spec.ts"],
            f"{front}/angular.json": [f"plugins/{plugin}/src/ui/**/*.spec.ts"],
            f"{front}/src/tailwind.css": [f"plugins/{plugin}/src/ui/**"],
            f"{front}/src/app/pages/settings/plugin-settings.registry.ts": [f'"@decaf-ts/harness-{plugin}/ui"', cls],
            f"plugins/{plugin}/tsconfig.json": ["src/ui"],
            "package.json": [f"plugins/{plugin} "],
            "AGENTS.md": [f"\n  {plugin}/ "],
            "PARITY.md": [f"@decaf-ts/harness-{'hooks' if plugin == 'hooks' else 'webhook'}"],
        }
        for path, wanted in need.items():
            text = read(path)
            bad += [f"{path}: missing {item!r}" for item in wanted if item not in text]
        for file in sorted((ROOT / f"plugins/{plugin}/src/ui").rglob("*")):
            if file.suffix in (".ts", ".html", ".scss") and not file.name.endswith(".spec.ts"):
                hit = FORBIDDEN.search(file.read_text())
                if hit:
                    bad.append(f"{file.relative_to(ROOT)}: forbidden {hit.group(0)!r}")
        locales = [keys(json.loads(read(f"{front}/src/assets/i18n/{lang}.json")).get("settings", {}).get(SETTINGS[plugin], {}))
                   for lang in ("en", "pt")]
        if not locales[0] or locales[0] != locales[1]:
            bad.append(f"i18n settings.{SETTINGS[plugin]}: empty or different between en and pt: {sorted(locales[0] ^ locales[1])}")
    return bad


problems = {"tree": tree, "conventions": conventions}[sys.argv[1]]()
print("\n".join(problems) or "OK")
sys.exit(1 if problems else 0)
