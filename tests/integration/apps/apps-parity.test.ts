/**
 * Phase 5.10 (AP-06) — apps and host parity gate (QA-run).
 *
 * This is the single scripted scenario exit test: it exercises the four
 * Phase-5 application surfaces together — host routes, headless one-shot, the
 * SDK over stdio, and the CLI web launcher lifecycle — each on its own isolated
 * port, asserts real behavior, then runs the whole scenario a second time and
 * asserts the normalized transcript is byte-for-byte identical.
 *
 * `run-apps-parity.mjs` additionally runs this file in two separate Node
 * processes and diffs the emitted transcripts to prove cross-process
 * determinism (see `harness/workdocs/parity/apps/`).
 *
 * The scenario needs the compiled CLI (`lib/cjs/backend/cli/bin.cjs`) and compiled SDK
 * stdio runtime (`lib/cjs/backend/sdk/server.cjs`); on a checkout before `npm run
 * build` the suite is reported as skipped, never a false failure.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  APPS_PARITY_SCENARIO,
  HAS_BUILT_ARTIFACTS,
  runAppsParityScenario,
  type AppsParityTranscript,
} from "./scenario";
import { SDK_PROTOCOL_VERSION, SDK_SERVER_NAME } from "../../../src/backend/sdk/protocol";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

// Service appends are INFO-loud; keep the parity run quiet and deterministic.
process.env.LEVEL = "error";

const EVIDENCE_DIR = resolve(__dirname, "..", "..", "..", "workdocs", "parity", "apps");

const suite = HAS_BUILT_ARTIFACTS ? it : it.skip;

function assertScenario(transcript: AppsParityTranscript): void {
  expect(transcript.scenario).toBe(APPS_PARITY_SCENARIO);

  // ---- host routes: static shell -----------------------------------------
  const shell = transcript.steps.hostRoutes.shell;
  expect(shell.rootStatus).toBe(200);
  expect(shell.rootHasTitle).toBe(true);
  expect(shell.assetStatus).toBe(200);
  expect(shell.assetHasConsole).toBe(true);
  expect(shell.fallbackStatus).toBe(200);
  expect(shell.fallbackHasTitle).toBe(true);
  expect(shell.missingStatus).toBe(404);

  // ---- host routes: directory picker -------------------------------------
  const directory = transcript.steps.hostRoutes.directory;
  expect(directory.listStatus).toBe(200);
  expect(directory.entries).toEqual([
    { name: "notes.txt", type: "file" },
    { name: "sub", type: "directory" },
  ]);
  expect(directory.relativeStatus).toBe(400);
  expect(directory.traversalStatus).toBe(400);
  expect(directory.missingStatus).toBe(403);
  expect(directory.fileStatus).toBe(400);
  expect(directory.createStatus).toBe(201);
  expect(directory.createJoined).toBe(true);
  expect(directory.duplicateStatus).toBe(409);
  expect(directory.invalidNameStatus).toBe(400);
  expect(directory.missingNameStatus).toBe(400);

  // ---- host routes: open-in-app ------------------------------------------
  const apps = transcript.steps.hostRoutes.apps;
  expect(apps.listStatus).toBe(200);
  expect(apps.catalog).toEqual([
    { id: "vscode", name: "Visual Studio Code" },
    { id: "file-manager", name: "File Manager" },
  ]);
  expect(apps.openStatus).toBe(201);
  expect(apps.openOpened).toBe(true);
  expect(apps.openApp).toBe("file-manager");
  expect(apps.openAction).toBe("open");
  expect(apps.openDryRun).toBe(true);
  expect(apps.revealStatus).toBe(201);
  expect(apps.revealApp).toBe("vscode");
  expect(apps.revealDryRun).toBe(true);
  expect(apps.relativeStatus).toBe(400);
  expect(apps.missingStatus).toBe(404);
  expect(apps.unknownAppStatus).toBe(400);

  // ---- host routes: plugin inventory -------------------------------------
  const plugins = transcript.steps.hostRoutes.plugins;
  expect(plugins.status).toBe(200);
  expect(plugins.trustModel).toBe("process");
  expect(plugins.total).toBe(plugins.names.length);
  expect(plugins.enabled + plugins.disabled).toBe(plugins.total);
  expect(plugins.aliasMatches).toBe(true);

  // ---- host routes: auth -------------------------------------------------
  const auth = transcript.steps.hostRoutes.auth;
  expect(auth).toEqual({
    tokenMissingStatus: 401,
    tokenInvalidStatus: 401,
    tokenValidStatus: 200,
    desktopMissingStatus: 401,
    desktopWrongStatus: 401,
    desktopValidStatus: 200,
  });

  // ---- headless one-shot -------------------------------------------------
  expect(transcript.steps.headless).toEqual({
    exitCode: 0,
    finishReason: "stop",
    text: "Mock response: apps parity headless",
    stepsAtLeastOne: true,
    sessionIdNonEmpty: true,
    turnIdNonEmpty: true,
  });

  // ---- SDK over stdio ----------------------------------------------------
  expect(transcript.steps.sdk).toEqual({
    serverName: SDK_SERVER_NAME,
    protocolVersion: SDK_PROTOCOL_VERSION,
    pong: true,
    promptSessionEcho: true,
    promptFinishReason: "stop",
    promptHasMock: true,
    promptStepsAtLeastOne: true,
    promptEventsAtLeastOne: true,
    notificationMethod: "session.event",
    notificationSessionEcho: true,
    eventHasType: true,
    eventSeqNumber: true,
    afterCloseRejects: true,
  });

  // ---- CLI web launcher lifecycle ----------------------------------------
  expect(transcript.steps.cli).toEqual({
    profile: "web",
    listened: true,
    urlHasPort: true,
    tcpAccepted: true,
    hostPluginsStatus: 200,
    sigtermHandled: true,
    cleanExit: true,
    portRebindable: true,
  });
}

describe("integration: apps and host parity scenario", () => {
  void suite(
    "exercises host routes + headless + SDK + CLI on isolated ports deterministically",
    async () => {
      const first = await runAppsParityScenario();
      assertScenario(first);

      const second = await runAppsParityScenario();
      assertScenario(second);

      // Deterministic evidence: the normalized transcript is byte-for-byte
      // equal across independent runs (no ports, pids, temp paths, session ids
      // or timestamps).
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));

      await mkdir(EVIDENCE_DIR, { recursive: true });
      await writeFile(
        resolve(EVIDENCE_DIR, "transcript.json"),
        `${JSON.stringify(first, null, 2)}\n`,
        "utf8"
      );

      const evidencePath = process.env.PARITY_APPS_EVIDENCE_PATH;
      if (evidencePath) {
        await mkdir(dirname(evidencePath), { recursive: true });
        await writeFile(
          evidencePath,
          `${JSON.stringify(first, null, 2)}\n`,
          "utf8"
        );
      }
    }
  );
});
