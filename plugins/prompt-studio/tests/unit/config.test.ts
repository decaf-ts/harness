import { describe, expect, it } from "vitest";
import {
  PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_PROGRAM,
  PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE,
  PromptStudioEnvironment,
  promptStudioCodeSandboxProgram,
  promptStudioRunsAtOnce,
} from "../../src/shared/config.js";

describe("Prompt Studio operator configuration", () => {
  it("reads PROMPT_STUDIO__RUNS_AT_ONCE, defaults to 4 and accepts whole numbers of at least 1", () => {
    const previous = process.env.PROMPT_STUDIO__RUNS_AT_ONCE;
    try {
      delete process.env.PROMPT_STUDIO__RUNS_AT_ONCE;
      expect(PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE).toBe(4);
      expect(promptStudioRunsAtOnce()).toBe(4);
      process.env.PROMPT_STUDIO__RUNS_AT_ONCE = "2";
      expect(PromptStudioEnvironment.promptStudio.runsAtOnce).toBe(2);
      expect(promptStudioRunsAtOnce()).toBe(2);
      process.env.PROMPT_STUDIO__RUNS_AT_ONCE = "1";
      expect(promptStudioRunsAtOnce()).toBe(1);
      for (const invalid of ["0", "-3", "1.5", "many"]) {
        process.env.PROMPT_STUDIO__RUNS_AT_ONCE = invalid;
        expect(promptStudioRunsAtOnce(), invalid).toBe(4);
      }
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__RUNS_AT_ONCE;
      else process.env.PROMPT_STUDIO__RUNS_AT_ONCE = previous;
    }
  });

  it("reads the code sandbox program from PROMPT_STUDIO__CODE_SANDBOX_PROGRAM then SANDBOX_BWRAP__PROGRAM, defaulting to bwrap", () => {
    const previous = process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
    const previousBwrap = process.env.SANDBOX_BWRAP__PROGRAM;
    try {
      delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      delete process.env.SANDBOX_BWRAP__PROGRAM;
      expect(PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_PROGRAM).toBe("bwrap");
      expect(promptStudioCodeSandboxProgram()).toBe("bwrap");
      process.env.SANDBOX_BWRAP__PROGRAM = "/usr/lib/decaf-harness/bwrap";
      expect(promptStudioCodeSandboxProgram()).toBe("/usr/lib/decaf-harness/bwrap");
      process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = "/custom/bwrap";
      expect(promptStudioCodeSandboxProgram()).toBe("/custom/bwrap");
    } finally {
      if (previous === undefined) delete process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM;
      else process.env.PROMPT_STUDIO__CODE_SANDBOX_PROGRAM = previous;
      if (previousBwrap === undefined) delete process.env.SANDBOX_BWRAP__PROGRAM;
      else process.env.SANDBOX_BWRAP__PROGRAM = previousBwrap;
    }
  });
});
