/**
 * @module harness-sandbox-bwrap/tests/unit/contracts.test
 * @summary Unit coverage for the Bubblewrap profile argv builders and the
 * denial/runner-failure classification contracts.
 */
import { beforeAll, describe, expect } from "vitest";
import "reflect-metadata";
import {
  itReportsOnFailure,
  ReportExpect,
  TestReporter,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import {
  bwrapProfileArgs,
  bwrapRunnerArgv,
  classifyBwrapDenial,
  classifyBwrapRunnerFailure,
} from "../../src/shared/contracts";

const BASE_PROFILE = [
  "--ro-bind",
  "/",
  "/",
  "--dev",
  "/dev",
  "--unshare-pid",
  "--proc",
  "/proc",
  "--die-with-parent",
];

describe("SAA-4357-T - sandbox-bwrap profile and classification", () => {
  let reporter: TestReporter;

  beforeAll(() => {
    reporter = new TestReporter("sandbox-bwrap-unit-contracts");
    setReporter(reporter);
  });

  void itReportsOnFailure(
    "STEP-1 - read-only profile is exactly the base profile",
    async () => {
      const report = new ReportExpect();
      const args = bwrapProfileArgs({
        mode: "read-only",
        workspaceRoot: "/repo",
      });
      report.assertToEqual(BASE_PROFILE, args, "profile");
      await reportObjects(reporter, report, { args });
    }
  );

  void itReportsOnFailure(
    "STEP-2 - workspace-write appends tmpfs and one deduped writable bind per root",
    async () => {
      const report = new ReportExpect();
      const args = bwrapProfileArgs({
        mode: "workspace-write",
        workspaceRoot: "/repo",
        additionalWritableRoots: ["/repo", "/extra", "/extra"],
      });
      report.assertToEqual(
        [
          ...BASE_PROFILE,
          "--tmpfs",
          "/tmp",
          "--bind",
          "/repo",
          "/repo",
          "--bind",
          "/extra",
          "/extra",
        ],
        args,
        "profile"
      );
      await reportObjects(reporter, report, { args });
    }
  );

  void itReportsOnFailure(
    "STEP-3 - runner argv prefixes the profile with the bwrap program",
    async () => {
      const report = new ReportExpect();
      const argv = bwrapRunnerArgv({
        mode: "read-only",
        workspaceRoot: "/repo",
      });
      report.assertToBe("bwrap", argv[0], "program");
      report.assertToEqual(BASE_PROFILE, argv.slice(1), "profile");
      await reportObjects(reporter, report, { argv });
    }
  );

  void itReportsOnFailure(
    "STEP-4 - Read-only file system is a denial and a zero exit never is",
    async () => {
      const report = new ReportExpect();
      const denied = classifyBwrapDenial(
        1,
        "write: Read-only file system",
        []
      );
      const zeroExit = classifyBwrapDenial(
        0,
        "write: Read-only file system",
        []
      );
      report.assertToBe(true, denied, "deniedOnNonZero");
      report.assertToBe(false, zeroExit, "deniedOnZero");
      await reportObjects(reporter, report, { denied, zeroExit });
    }
  );

  void itReportsOnFailure(
    "STEP-5 - a fatal bwrap diagnostic is a runner failure, not a denial",
    async () => {
      const report = new ReportExpect();
      const fatal =
        "bwrap: Failed to create new namespace: Operation not permitted";
      const stderr = `${fatal}\nwrite: Read-only file system`;
      const failure = classifyBwrapRunnerFailure(1, stderr);
      const denied = classifyBwrapDenial(1, stderr);
      report.assertToBe(fatal, failure, "runnerFailure");
      report.assertToBe(false, denied, "denied");
      await reportObjects(reporter, report, { failure, denied });
    }
  );

  void itReportsOnFailure(
    "STEP-6 - a zero exit is never a runner failure",
    async () => {
      const report = new ReportExpect();
      const failure = classifyBwrapRunnerFailure(
        0,
        "bwrap: Failed to create new namespace"
      );
      report.assertToBe(undefined, failure, "runnerFailure");
      await reportObjects(reporter, report, { failure });
    }
  );

  void itReportsOnFailure(
    "STEP-7 - permission denied and operation not permitted are denials",
    async () => {
      const report = new ReportExpect();
      const permission = classifyBwrapDenial(
        1,
        "touch: cannot touch '/etc/x': Permission denied"
      );
      const operation = classifyBwrapDenial(
        1,
        "open: Operation not permitted"
      );
      report.assertToBe(true, permission, "permissionDenied");
      report.assertToBe(true, operation, "operationNotPermitted");
      await reportObjects(reporter, report, { permission, operation });
    }
  );

  void itReportsOnFailure(
    "STEP-8 - a mid-line bwrap: mention is a real command failure, not a runner failure",
    async () => {
      const report = new ReportExpect();
      const stderr =
        "mytool: cannot run: bwrap: is not a recognized subcommand";
      const failure = classifyBwrapRunnerFailure(1, stderr);
      const denied = classifyBwrapDenial(1, stderr);
      report.assertToBe(undefined, failure, "runnerFailure");
      report.assertToBe(false, denied, "denied");
      await reportObjects(reporter, report, { failure, denied });
    }
  );

  void itReportsOnFailure(
    "STEP-9 - an indented leading bwrap: diagnostic is still a runner failure",
    async () => {
      const report = new ReportExpect();
      const failure = classifyBwrapRunnerFailure(
        1,
        "  bwrap: Failed to create new namespace: Operation not permitted"
      );
      report.assertToBeDefined(failure, "runnerFailure");
      await reportObjects(reporter, report, { failure });
    }
  );
});

describe("protected directories in a writable root", () => {
  it("mounts them read-only after the binds and keeps a nested root writable", () => {
    const args = bwrapProfileArgs({
      mode: "workspace-write",
      workspaceRoot: "/w",
      additionalWritableRoots: ["/w/a/data/own"],
      protectedRoots: ["/w/a/data", "/elsewhere"],
    });
    expect(args.slice(args.indexOf("--bind-try"))).toEqual([
      "--bind-try",
      "/w/a",
      "/w/a",
      "--ro-bind-try",
      "/w/a/data",
      "/w/a/data",
      "--bind",
      "/w/a/data/own",
      "/w/a/data/own",
    ]);
  });

  it("never opens a protected directory again for one inside or around it", () => {
    const mounts = (protectedRoots: string[], additionalWritableRoots?: string[]) => {
      const args = bwrapProfileArgs({
        mode: "workspace-write",
        workspaceRoot: "/w",
        ...(additionalWritableRoots ? { additionalWritableRoots } : {}),
        protectedRoots,
      });
      return args.slice(args.indexOf("--ro-bind-try")).join(" ");
    };
    for (const siblings of [["/w/h/data", "/w/h/home"], ["/w/h/home", "/w/h/data"]]) {
      const args = bwrapProfileArgs({ mode: "workspace-write", workspaceRoot: "/w", protectedRoots: siblings });
      expect(args.slice(args.indexOf("--bind-try"))).toEqual([
        "--bind-try", "/w/h", "/w/h",
        ...siblings.flatMap((path) => ["--ro-bind-try", path, path]),
      ]);
    }
    for (const order of [["/w/a", "/w/a/b/c"], ["/w/a/b/c", "/w/a"]]) {
      expect(mounts(order)).toBe("--ro-bind-try /w/a /w/a");
      expect(mounts(order, ["/w/a/b"])).toBe(
        "--ro-bind-try /w/a /w/a --bind /w/a/b /w/a/b --ro-bind-try /w/a/b/c /w/a/b/c"
      );
    }
  });
});
