import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { AgentHierarchyService } from "../../core/hierarchy/AgentHierarchyService";
import type {
  AddAgentHierarchyNodeRequest,
  CreateAgentHierarchyRequest,
  ReorderAgentHierarchyRequest,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
} from "../../core/hierarchy/types";

function hierarchies(): AgentHierarchyService {
  return Service.get<AgentHierarchyService>("harness-agent-hierarchies");
}

/**
 * @description REST surface for persisted agent hierarchies.
 * @summary Mounted at `/hierarchies`. Exposes hierarchy CRUD, node
 * add/update/reorder/delete, and resolution (by id or by root agent) on top of
 * {@link AgentHierarchyService}. Resolution returns the fully expanded tree
 * with each agent profile and its per-node instruction override, which is the
 * contract the agentic runtime consumes.
 * @class AgentHierarchyController
 * @category Server
 */
@Controller("hierarchies")
export class AgentHierarchyController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List persisted hierarchies, optionally scoped.
   * @param {string} [namespace] - only hierarchies in this namespace.
   * @param {string} [ownerId] - only hierarchies owned by this id.
   * @param {string} [rootAgentId] - only hierarchies rooted at this agent.
   * @return {Promise<AgentHierarchyView[]>} the matching hierarchy views.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Get()
  list(
    @Query("namespace") namespace?: string,
    @Query("ownerId") ownerId?: string,
    @Query("rootAgentId") rootAgentId?: string
  ) {
    return hierarchies().list({ namespace, ownerId, rootAgentId }, this.context);
  }

  /**
   * @description Create a hierarchy with its implicit root and optional
   * descendants.
   * @param {CreateAgentHierarchyRequest} body - the create payload.
   * @return {Promise<AgentHierarchyView>} the created hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Post()
  create(@Body() body: CreateAgentHierarchyRequest) {
    return hierarchies().create(body, this.context);
  }

  /**
   * @description Resolve the newest hierarchy rooted at a given agent.
   * @param {string} rootAgentId - the root agent profile id.
   * @param {string} [namespace] - only hierarchies in this namespace.
   * @param {string} [ownerId] - only hierarchies owned by this id.
   * @return {Promise<ResolvedAgentHierarchy|undefined>} the expanded tree, or
   * `undefined` when the agent has no hierarchy.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Get("resolve")
  resolveByRoot(
    @Query("rootAgentId") rootAgentId: string,
    @Query("namespace") namespace?: string,
    @Query("ownerId") ownerId?: string
  ) {
    return hierarchies().resolveByRoot(
      rootAgentId,
      { namespace, ownerId },
      this.context
    );
  }

  /**
   * @description Fetch one hierarchy with its serialised node list.
   * @param {string} id - the hierarchy id.
   * @return {Promise<AgentHierarchyView>} the hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return hierarchies().get(id, this.context);
  }

  /**
   * @description Copy a hierarchy with every rule, phase, place and limit of it.
   * @param {string} id - the hierarchy id.
   * @return {Promise<AgentHierarchyView>} the created copy.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Post(":id/copy")
  copy(@Param("id") id: string) {
    return hierarchies().copy(id, this.context);
  }

  /**
   * @description Patch hierarchy metadata and/or re-point the root agent.
   * @param {string} id - the hierarchy id.
   * @param {UpdateAgentHierarchyRequest} body - the fields to change.
   * @return {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateAgentHierarchyRequest) {
    return hierarchies().update(id, body ?? {}, this.context);
  }

  /**
   * @description Delete a hierarchy and every node it owns.
   * @param {string} id - the hierarchy id.
   * @return {Promise<object>} the removal receipt with `id` and `removed`.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Delete(":id")
  async remove(@Param("id") id: string) {
    await hierarchies().remove(id, this.context);
    return { id, removed: true };
  }

  /**
   * @description Resolve a hierarchy into its fully expanded runnable tree.
   * @param {string} id - the hierarchy id.
   * @return {Promise<ResolvedAgentHierarchy>} the expanded tree.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Get(":id/resolve")
  resolve(@Param("id") id: string) {
    return hierarchies().resolve(id, this.context);
  }

  /**
   * @description Append one child node to a hierarchy.
   * @param {string} id - the hierarchy id.
   * @param {AddAgentHierarchyNodeRequest} body - the node to add.
   * @return {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Post(":id/nodes")
  addNode(
    @Param("id") id: string,
    @Body() body: AddAgentHierarchyNodeRequest
  ) {
    return hierarchies().addNode(id, body, this.context);
  }

  /**
   * @description Patch one hierarchy node's parent, instructions, label, or
   * order.
   * @param {string} id - the hierarchy id.
   * @param {string} nodeId - the node to patch.
   * @param {UpdateAgentHierarchyNodeRequest} body - the fields to change.
   * @return {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Patch(":id/nodes/:nodeId")
  updateNode(
    @Param("id") id: string,
    @Param("nodeId") nodeId: string,
    @Body() body: UpdateAgentHierarchyNodeRequest
  ) {
    return hierarchies().updateNode(id, nodeId, body ?? {}, this.context);
  }

  /**
   * @description Remove a node and its entire subtree.
   * @param {string} id - the hierarchy id.
   * @param {string} nodeId - the node to remove.
   * @return {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Delete(":id/nodes/:nodeId")
  removeNode(
    @Param("id") id: string,
    @Param("nodeId") nodeId: string
  ) {
    return hierarchies().removeNode(id, nodeId, this.context);
  }

  /**
   * @description Apply a new sibling order under one parent.
   * @param {string} id - the hierarchy id.
   * @param {ReorderAgentHierarchyRequest} body - the parent and ordered ids.
   * @return {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @method
   * @memberOf AgentHierarchyController
   */
  @Post(":id/nodes/reorder")
  reorder(
    @Param("id") id: string,
    @Body() body: ReorderAgentHierarchyRequest
  ) {
    return hierarchies().reorder(id, body, this.context);
  }
}
