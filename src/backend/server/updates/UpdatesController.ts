import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import {
  DecafRequestContext,
  DecafStreamModule,
  EventsController,
  EventsSubscriptionController,
  OBSERVER_EVENTS_OPTIONS,
  ObserverSubscriptionRegistry,
} from "@decaf-ts/for-nest";
import { Body, Controller, Inject, Post, Req, type DynamicModule, type MessageEvent } from "@nestjs/common";
import type { Observable } from "rxjs";
import { HarnessError } from "../../../shared/errors";
import { UPDATES_LIMITS, UPDATES_PATH } from "../../../shared/updates";
import { UPDATES_ALIAS, type UpdateSourceService } from "../../core/updates/UpdateSourceService";
import type { UpdateSubscriptions } from "./UpdateSubscriptions";
import { remoteVisitorOf } from "@decaf-ts/harness-plugin-sdk/shared";
import { deviceMayObserveTopic } from "../../../shared/remote/device-routes";

/**
 * @description decaf's event stream without its route by model
 * @summary `GET /updates/:model` writes the raw arguments of an event; nothing asks for it, so an
 * override without a route decorator takes it off.
 * @class UpdatesStreamController
 * @extends EventsController
 * @category Server
 */
@Controller()
class UpdatesStreamController extends EventsController {
  override listenForModel(model: string): Observable<MessageEvent> {
    return super.listenForModel(model);
  }
}

/**
 * @description `POST /updates/subscribe` and `/unsubscribe`
 * @summary decaf's subscription controller, after the check of each item: the answer lists the
 * accepted topics only.
 * @class UpdatesController
 * @extends EventsSubscriptionController
 * @category Server
 */
@Controller()
export class UpdatesController extends EventsSubscriptionController {
  constructor(
    clientContext: DecafRequestContext,
    @Inject(OBSERVER_EVENTS_OPTIONS) options: { subscriptionMode?: boolean },
    registry: ObserverSubscriptionRegistry
  ) {
    super(clientContext, options, registry);
  }

  /**
   * @description Replaces the list of items of a page
   * @param {Object} body - `{ topics }`, the whole list.
   * @return {Promise<Object>} the accepted topics.
   * @throws {HarnessError} 400 without a list or above 256 topics.
   */
  @Post("subscribe")
  override async subscribe(
    @Body() body: { topics?: string[] },
    @Req() request?: { headers?: object }
  ): Promise<Record<string, any>> {
    const topics = body?.topics;
    if (!Array.isArray(topics) || topics.length > UPDATES_LIMITS.topics) {
      throw new HarnessError(`"topics" must be a list of at most ${UPDATES_LIMITS.topics}`, "ValidationError", 400);
    }
    const visitor = request ? remoteVisitorOf({ headers: request.headers }) : undefined;
    const allowed = topics.filter((topic) => deviceMayObserveTopic(visitor, topic));
    const sources = Service.get<UpdateSourceService>("harness-update-sources");
    return super.subscribe({ topics: await sources.accept(allowed) });
  }
}

/**
 * @description The Nest module of the SSE side of the updates entry
 * @summary decaf's stream module in subscription mode, with two changes: {@link UpdatesController}
 * in place of its subscription controller and the given subscriptions as its registry.
 * @param {UpdateSubscriptions} subscriptions - the registry, shared with the WebSocket side.
 * @return {DynamicModule} the module.
 * @function updatesModule
 * @category Server
 */
export function updatesModule(subscriptions: UpdateSubscriptions): DynamicModule {
  const decaf = DecafStreamModule.forFlavours([UPDATES_ALIAS], UPDATES_PATH, { subscriptionMode: true });
  return {
    ...decaf,
    controllers: [UpdatesStreamController, UpdatesController],
    providers: (decaf.providers ?? []).map((provider) =>
      provider === ObserverSubscriptionRegistry
        ? { provide: ObserverSubscriptionRegistry, useValue: subscriptions }
        : provider
    ),
  };
}
