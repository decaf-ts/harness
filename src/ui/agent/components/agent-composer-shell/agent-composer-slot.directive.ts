import { Directive } from '@angular/core';

/**
 * Marker directive for the projected slots of `ngx-decaf-agent-composer-shell`.
 *
 * It matches the four public marker attributes (`agentComposerAccessory`, `agentComposerDock`,
 * `agentComposerTools`, `agentComposerFooter`). The shell reads them through a content query, so it
 * knows a slot is present before `<ng-content>` renders it. Consumers must list this directive in
 * the `imports` of the component whose template holds the markers.
 *
 * @example
 * ```html
 * <ngx-decaf-agent-composer-shell>
 *   <span agentComposerFooter>Footer</span>
 * </ngx-decaf-agent-composer-shell>
 * ```
 */
@Directive({
  standalone: true,
  // The public marker contract is camelCase; the directive-selector rule requires kebab-case with a prefix.
  // eslint-disable-next-line @angular-eslint/directive-selector
  selector: '[agentComposerAccessory], [agentComposerDock], [agentComposerTools], [agentComposerFooter]',
})
export class AgentComposerSlotDirective {}
