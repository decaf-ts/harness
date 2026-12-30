/**
 * @module harness/tests/unit/server/audit-inbox-exposure.test
 * @summary F1 regression for SAA-3377: the audit and inbox projection models
 * must stay registered for persistence but off the generated for-nest CRUD
 * surface. The harness module factory is imported with only `getModuleFor`
 * replaced, so the real `controllerExposure` defaults it builds are what is
 * under test. No server is booted.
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
    // plugin models reached by the server module import use it as a decorator
    expose: () => () => undefined,
    Service,
  };
});

import "reflect-metadata";
import { createHarnessServerModule } from "../../../src/backend/server/module.js";
import { describe, it, expect, vi } from "vitest";

describe("audit and inbox generated-route exposure", () => {
  it("keeps AuditEntry and InboxItem off the generated CRUD routes", () => {
    mockCapturedModuleOptions = undefined;

    createHarnessServerModule({
      decaf: {} as any,
      flavour: "test",
    });

    expect(mockCapturedModuleOptions).toBeDefined();
    expect(mockCapturedModuleOptions?.controllerExposure).toMatchObject({
      AuditEntry: false,
      InboxItem: false,
    });
  });

  it("lets a caller override the secure default for each model", () => {
    mockCapturedModuleOptions = undefined;

    createHarnessServerModule({
      decaf: {} as any,
      flavour: "test",
      controllerExposure: { AuditEntry: true },
    });

    expect(mockCapturedModuleOptions?.controllerExposure).toMatchObject({
      AuditEntry: true,
      InboxItem: false,
    });
  });
});
