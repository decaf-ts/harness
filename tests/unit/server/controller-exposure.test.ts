/**
 * @module harness/tests/unit/server/controller-exposure.test
 * @summary Regression for SAA-3655: every registered persistence model whose
 * writes must pass a domain service invariant stays off the generated for-nest
 * CRUD surface by default. The real `controllerExposure` object built by
 * `createHarnessServerModule` is captured with only `getModuleFor` replaced, so
 * the secure defaults are what is under test. No server is booted.
 */

let mockCapturedModuleOptions: Record<string, any> | undefined;

vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property?: string,
    descriptor?: PropertyDescriptor
  ) => descriptor ?? _target;
  const classDecorator = () => (target: unknown) => target;
  const paramDecorator = () => () => undefined;
  return {
    Module: classDecorator,
    Controller: classDecorator,
    Injectable: classDecorator,
    Catch: () => classDecorator,
    UseGuards: () => methodDecorator,
    Get: methodDecorator,
    Post: methodDecorator,
    Put: methodDecorator,
    Patch: methodDecorator,
    Delete: methodDecorator,
    Sse: methodDecorator,
    HttpCode: () => paramDecorator,
    Body: paramDecorator,
    Inject: paramDecorator,
    Param: paramDecorator,
    Query: paramDecorator,
    Headers: paramDecorator,
    Req: paramDecorator,
    Res: paramDecorator,
    ArgumentsHost: class {},
    ExecutionContext: class {},
    CanActivate: class {},
    NotFoundException: class extends Error {},
    StreamableFile: class {
      constructor(readonly buffer?: unknown) {}
    },
  };
});

vi.mock("@decaf-ts/for-nest", () => {
  function Service(...args: any[]) {
    void args;
    return (target: unknown, key?: string, index?: number) => {
      void target;
      void key;
      void index;
      return undefined;
    };
  }
  (Service as any).get = () => undefined;
  return {
    expose: () => () => undefined,
    DecafCoreModule: {
      forRoot: () => ({}),
    },
    getModuleFor: () => ({
      forRoot: (_flavour: string, options: Record<string, any>) => {
        mockCapturedModuleOptions = options;
        return {};
      },
    }),
    DecafRequestContext: class DecafRequestContext {},
    // the updates entry of the server module extends and configures these
    EventsController: class {},
    EventsSubscriptionController: class {},
    ObserverSubscriptionRegistry: class {},
    DecafStreamModule: { forFlavours: () => ({ module: class {} }) },
    OBSERVER_EVENTS_OPTIONS: "observer-events-options",
    Service,
  };
});

import "reflect-metadata";
import { createHarnessServerModule } from "../../../src/backend/server/module.js";
import { describe, it, expect, vi } from "vitest";

const DENIED_BY_DEFAULT = [
  "Session",
  "SessionEvent",
  "Settings",
  "SkillRecord",
  "SkillImport",
  "Task",
  "TaskDependency",
  "Project",
  "AgentProfile",
  "AgentProfileVersion",
  "AgentHierarchy",
  "AgentHierarchyNode",
  "Workflow",
  "WorkflowVersion",
  "WorkflowRun",
  "WorkflowRunEvent",
  "CreatorRequest",
  "CreatorAuditEvent",
  "AuditEntry",
  "InboxItem",
  "FilesSettings",
  "BrowserSettings",
  "MemoryEntry",
  "MemorySkillVersion",
  "MemorySkillAlias",
  "TerminalInteraction",
  "WorkflowRoleConfiguration",
  "WorkflowPreferences",
  "WorkflowPotetoMode",
  "EvalSuite",
  "EvalCase",
  "EvalRun",
  "EvalCaseResult",
  "PromptEvalRun",
  "Secret",
  "CredentialBinding",
  "IntegrationBinding",
  "Attachment",
] as const;

describe("generated CRUD exposure defaults", () => {
  it("keeps every invariant-bearing registered model off the generated routes", () => {
    mockCapturedModuleOptions = undefined;

    createHarnessServerModule({
      decaf: {} as any,
      flavour: "test",
    });

    expect(mockCapturedModuleOptions).toBeDefined();
    for (const model of DENIED_BY_DEFAULT) {
      expect(mockCapturedModuleOptions?.controllerExposure[model]).toBe(false);
    }
  });

  it("suppresses generated Secret CRUD by default", () => {
    mockCapturedModuleOptions = undefined;

    createHarnessServerModule({
      decaf: {} as any,
      flavour: "test",
    });

    expect(mockCapturedModuleOptions?.controllerExposure.Secret).toBe(false);
  });

  it("lets a caller override a default except the pinned Attachment entry", () => {
    mockCapturedModuleOptions = undefined;

    createHarnessServerModule({
      decaf: {} as any,
      flavour: "test",
      controllerExposure: { Session: true, Attachment: true },
    });

    expect(mockCapturedModuleOptions?.controllerExposure).toMatchObject({
      Session: true,
      Attachment: false,
    });
  });
});
