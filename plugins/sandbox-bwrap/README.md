# @decaf-ts/harness-sandbox-bwrap

Bubblewrap (`bwrap`) OS sandbox runner for the decaf harness. It turns the
harness logical sandbox policy (`read-only`, `workspace-write`,
`danger-full-access`) into a real filesystem boundary for shell and subprocess
argv, so writes outside the allowed roots fail at the kernel instead of only in
tool logic.

This is a **backend-only** v2 harness plugin (`apiVersion: 2`). It adds no UI,
no contribution kind, and no root slot. It registers one runner through the
reversible core seam `SandboxPolicyService.registerProvider(...)` with the
stable id `sandbox-bwrap` and priority `100`; disabling the plugin unwinds that
registration and the core policy falls back to logical-only.

> **Scope:** Bubblewrap here confines the **filesystem** (mounts and a private
> PID namespace) only. It does **not** isolate the network: a confined command
> can still open sockets unless the host adds its own network policy. Do not
> treat this runner as a network sandbox.
>
> **`build` profile and the AppArmor rule.** The `build` profile
> (`profile: "build"` / `minimalRoot: true`, used by the `creator` plugin to run
> a confined build with `--unshare-net`) creates a network namespace and brings
> its loopback up; under the AppArmor rule that ships with the desktop app that
> needs `capability net_admin,` in the program profile. The packaged rule does
> not grant it because `creator` is not in the desktop pack; add that line to
> the local override (`/etc/apparmor.d/local/decaf-harness-bwrap`) if a host
> uses the `build` profile with that rule.

## Enable

The plugin is **disabled by default**. It activates only when its package name
is in the boot allowlist and the package is discoverable:

```bash
# from harness/
npm run build
npm run build:plugins

PLUGINS__ENABLED__0=@decaf-ts/harness-sandbox-bwrap \
HARNESS__SANDBOX__MODE=workspace-write \
node bin/harness.cjs web

# or boot every built plugin from compiled source in place
npm run mmpm
```

- `PLUGINS__ENABLED__N` is the boot allowlist; the loader compares package
  names. `plugins.disabled` wins over `plugins.enabled`.
- The default `source` loading mode reads the built package from
  `plugins/sandbox-bwrap` in place; `PLUGINS__MODE=npm` scans
  `plugins.roots` (`PLUGINS__ROOTS__N`, …) and `~/.decaf-harness/plugins`
  instead. See [plugin loading modes](../../workdocs/plugin-loading-modes.md).
- `HARNESS__SANDBOX__MODE` is the deployment default resolved by the core base
  bundle (`read-only` when unset). The plugin confines whatever resolved policy
  the core service hands it.
- `SANDBOX_BWRAP__PROGRAM` selects the Bubblewrap executable used for the
  availability probe and for every confined command (default `bwrap`). It is
  read through `Environment.accumulate`; an explicit `program` option passed to
  the provider or bundle overrides it.

Install the system dependency on the host:

```bash
sudo apt-get install bubblewrap   # Debian/Ubuntu
```

Bubblewrap also needs a Linux kernel that allows unprivileged user namespaces.
Without a usable `bwrap` the plugin fails closed (see below); it never widens
access.

## Behavior matrix

| Condition | Result |
|:--|:--|
| Plugin enabled, Linux, `bwrap` usable | Runner argv is `bwrap <profile> -- <argv>`; OS enforcement is reported as `full`. |
| Plugin enabled, Linux, `bwrap` missing or cannot create a namespace | **Fail closed**: `SandboxUnavailableError` (`SANDBOX_UNAVAILABLE`, `sandboxCode: "SANDBOX_UNAVAILABLE"`, HTTP 503). The command is **not** run unconfined. |
| Plugin enabled, non-Linux host | **Fail closed**: explicit `SandboxUnavailableError` (`SANDBOX_UNAVAILABLE`). Bubblewrap is Linux-only; install a platform runner or use `danger-full-access`. |
| Plugin enabled, `danger-full-access` | Pass-through: no Bubblewrap profile is built (there is nothing to confine in this mode); the argv runs unchanged and enforcement is reported as `none` (passthrough), not `full`. |
| Plugin disabled / not installed | No runner is registered, so the core policy resolves to logical-only (`enforcement: partial`). A `read-only`/`workspace-write` shell, PTY, or subprocess call then **fails closed** with `SANDBOX_UNAVAILABLE` (503) because it is not OS-enforced; it is never executed unconfined. `danger-full-access` still passes through. |

## Profile and fail-closed semantics

`read-only` mounts the host root read-only, a fresh `/dev`, a private PID
namespace with `/proc`, and `--die-with-parent`. `workspace-write` additionally
adds an ephemeral `/tmp` and a writable bind for the canonical workspace root
and each validated additional writable root. Symlinked writable grants are
rejected; pass the physical directory.

A protected directory of the policy (the harness data) inside a writable root is
mounted read-only after the writable binds, and every directory between the two
is bound onto itself so that a command cannot rename it away. A writable root
nested inside a protected directory stays writable.

The runner is fail-closed at every step:

- A host that cannot run Bubblewrap (missing binary, unusable user namespaces,
  or a non-Linux platform) raises `SANDBOX_UNAVAILABLE` before the command
  starts. The host treats that as "refuse to run", never "run unconfined".
- A `bwrap:` fatal diagnostic that **leads** a stderr line on a non-zero exit is
  classified as a **runner failure** (`SANDBOX_RUNNER_FAILED`, 502) and is never
  reported as a denial. A command failure that merely contains `bwrap:` mid-line
  is not masked as a runner failure.
- Only a non-zero exit whose stderr matches a denial signature with no
  runner-failure rule is reported as an OS denial; a zero exit or a missing
  confinement result is never a denial.
- Disabling the plugin removes the registration, so the policy resolves to
  logical-only instead of keeping a stale runner; because logical-only is not
  `full` enforcement, the host refuses to run a confined command rather than
  running it unconfined.

## Residual risk: read access to the host

The base profile uses `--ro-bind / /`: the confined process can **read** the
entire host filesystem read-only, including `/etc`, `$HOME`, and secret files
such as `~/.ssh`. This is the same residual exposure the packaged
`LocalSandboxProvider` has, and it is inherited rather than expanded by this
plugin. It means `read-only`/`workspace-write` protect against **writes** and
mount changes, but a confined command can still read secrets that are readable by
the harness process user and exfiltrate them over the network (see the network
scope note above).

If the host holds secrets that the confined command must not read, do not rely on
this profile alone: run the harness as a dedicated user without access to those
files, mount only the workspace into the host/container, or replace the base
profile with one that binds only the workspace plus system runtime paths and
masks `$HOME`/secret directories. Do not widen the binds without documenting the
change here.

## Classification

The runner reports the signatures the host uses after the command exits:

- **Denial** — stderr contains `read-only file system`, `permission denied`, or
  `operation not permitted` and no runner-failure signature; the host appends the
  standard sandbox denial marker.
- **Runner failure** — a stderr line begins with the fatal `bwrap: ` prefix on a
  non-zero exit; the host raises `SANDBOX_RUNNER_FAILED` (502) instead of
  treating the command as executed. A mid-line `bwrap: ` mention is not a runner
  failure.

## Programmatic use

```typescript
import {
  BwrapSandboxProvider,
  bwrapProfileArgs,
  classifyBwrapDenial,
} from "@decaf-ts/harness-sandbox-bwrap";

const provider = new BwrapSandboxProvider({ probeTimeoutMs: 5_000 });
const confined = await provider.confine(["ls", "-la"], {
  mode: "read-only",
  workspaceRoot: "/repo",
});
```

`BwrapSandboxProvider` accepts injectable `platform` and `probe` overrides so
tests can exercise the unavailable path without a real Bubblewrap install. The
availability probe result is cached and reset by `dispose()` when the owning
plugin is disabled.

## Boundaries

- No bundle under `harness/upstream` is imported or modified.
- No `apiVersion` bump, no new root slot, no new contribution kind.
- Every registration and the provider probe cache are unwound through
  `ctx.effect`, so disabling the plugin restores logical-only policy.
- Filesystem confinement only: there is no network namespace or egress filter,
  so a confined command can still reach the network.
- Requires the system `bwrap` binary and a Linux kernel that allows unprivileged
  user namespaces. Without them the plugin fails closed; it never widens access.
