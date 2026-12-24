/**
 * @module stories/pages/sessions
 * @description The mock sessions of the `Pages/Workspace` story, in list order.
 * @summary A new session is one file here and one name added to {@link SESSIONS}.
 */
import type { MockSession } from '../session-fixture';
import { bugFix } from './bug-fix';
import { customerRegistration } from './customer-registration';
import { emptySession } from './empty';
import { genUiComponents } from './gen-ui-components';
import { longConversation } from './long-conversation';
import { mapAndDiagrams } from './map-and-diagrams';
import { projectPlan } from './project-plan';
import { salesReport } from './sales-report';
import { waitingForPermission } from './waiting-for-permission';
import { withProblems } from './with-problems';

/**
 * @description Every mock session shown in the story sidebar.
 * @const SESSIONS
 * @memberOf module:stories/pages/sessions
 */
export const SESSIONS: readonly MockSession[] = [
  salesReport,
  projectPlan,
  customerRegistration,
  bugFix,
  waitingForPermission,
  mapAndDiagrams,
  withProblems,
  longConversation,
  genUiComponents,
  emptySession,
];
