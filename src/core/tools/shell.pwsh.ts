/**
 * PowerShell support for the shell seam: executable discovery, literal
 * single-quote escaping, and the persistent-command wrapper. Mirrors the
 * upstream `pwsh-local` resolution order and the `tool-pwsh-persistent`
 * wrapper semantics while staying dependency-free for testing.
 * @module shell/pwsh
 */
import { lstatSync } from "node:fs";
import { win32 } from "node:path";
import type { ExistsProbe, ShellMarkers } from "./shell.types";

/**
 * UTF-8 output pinning prepended to one-shot `-Command` invocations. Windows
 * PowerShell 5.1 writes the OEM code page by default, which garbles non-ASCII
 * output; PowerShell 7 and later already default to UTF-8.
 */
export const PWSH_ENCODING_PREAMBLE =
  "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $OutputEncoding = [System.Text.UTF8Encoding]::new($false); ";

/** argv flags that make PowerShell suitable for non-interactive tool output. */
export const PWSH_FLAGS = [
  "-NoLogo",
  "-NoProfile",
  "-NonInteractive",
] as const;

/**
 * Default existence probe. `lstat` opens the entry itself instead of following
 * reparse points, so a Microsoft Store execution alias is seen on every
 * supported Node release and a real directory never matches.
 * @param candidate - path to probe.
 * @returns whether the candidate can be spawned.
 */
export function defaultExists(candidate: string): boolean {
  try {
    const stat = lstatSync(candidate);
    return stat.isFile() || stat.isSymbolicLink();
  } catch {
    // ENOENT (vanished between listing and probing) is the only expected
    // failure; any other error names an unspawnable path, so false is safe.
    return false;
  }
}

/**
 * Well-known Windows PowerShell install locations plus PATH entries, newest
 * first. Explicitly parameterized so resolution is a pure function of its
 * inputs on every platform.
 * @param env - environment to probe; defaults to the process environment.
 * @returns candidate `pwsh` executable paths in resolution order.
 */
export function candidatePwshPaths(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  const programFiles = env.ProgramFiles ?? env.PROGRAMFILES ?? "C:\\Program Files";
  const systemRoot = env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows";
  const candidates = [win32.join(programFiles, "PowerShell", "7", "pwsh.exe")];
  for (const entry of (env.PATH ?? env.Path ?? "").split(";")) {
    const trimmed = entry.trim().replace(/^"|"$/g, "");
    if (trimmed.length === 0) continue;
    candidates.push(win32.join(trimmed, "pwsh.exe"));
  }
  candidates.push(
    win32.join(
      systemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe"
    )
  );
  return candidates;
}

/**
 * Resolve the PowerShell executable to spawn.
 * @param configured - explicit path, trusted as-is when non-empty.
 * @param env - environment probed on Windows; defaults to `process.env`.
 * @param platform - platform to resolve for; defaults to `process.platform`.
 * @param exists - existence probe; defaults to {@link defaultExists}.
 * @returns the first existing well-known Windows location, else `pwsh` for
 * PATH resolution.
 */
export function resolvePwshPath(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: ExistsProbe = defaultExists
): string {
  if (configured !== undefined && configured.length > 0) return configured;
  if (platform === "win32") {
    for (const candidate of candidatePwshPaths(env)) {
      if (exists(candidate)) return candidate;
    }
  }
  return "pwsh";
}

/**
 * Quote a value as a PowerShell single-quoted literal (single quotes are
 * escaped by doubling). Safe for `Set-Location -LiteralPath` and `$env:KEY =`.
 * @param value - raw value; NUL bytes are rejected.
 * @returns the quoted literal.
 */
export function quotePwshArg(value: string): string {
  if (value.includes("\0")) {
    throw new Error("shell quotation rejects NUL bytes");
  }
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Escape command text for embedding in the wrapper's double-quoted string.
 * Backticks escape every character: backtick first so the escapes inserted
 * here are never re-escaped, then `$`, `"`, `\r`/`\n` and ESC so multi-line
 * commands and raw control bytes ride one physical input line without
 * PSReadLine mangling.
 * @param value - the model's PowerShell command text.
 * @returns the escaped double-quoted-string body.
 */
export function quoteForPwsh(value: string): string {
  return value
    .replaceAll("`", "``")
    .replaceAll('"', '`"')
    .replaceAll("$", "`$")
    .replaceAll("\r", "")
    .replaceAll("\n", "`n")
    .replaceAll("\x1b", "`e");
}

/**
 * Build the nonce-framed wrapper that evaluates `command` in a persistent
 * PowerShell session and reports its exit status and current directory.
 * @param command - PowerShell command text to evaluate.
 * @param markers - nonce-delimited framing markers.
 * @returns the wrapper line to write to the persistent shell.
 */
export function buildPwshCommand(
  command: string,
  markers: ShellMarkers
): string {
  const body = quoteForPwsh(command);
  return `Write-Output '${markers.start}'; $LASTEXITCODE = $null; $__s = 1; try { Invoke-Expression "${body}"; $__ok = $? } catch { $__ok = $false }; if ($null -ne $LASTEXITCODE) { $__s = [int]$LASTEXITCODE } else { $__s = if ($__ok) { 0 } else { 1 } }; Write-Output ('${markers.end}' + $__s); Write-Output ('${markers.cwd}' + (Get-Location).Path)`;
}
