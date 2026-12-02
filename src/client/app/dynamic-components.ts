import { InjectionToken } from "@angular/core";
import {
  CardComponent,
  CrudFieldComponent,
  CrudFormComponent,
  DashboardComponent,
  EmptyStateComponent,
  FieldsetComponent,
  FileUploadComponent,
  FilterComponent,
  IconComponent,
  LayoutComponent,
  ListComponent,
  ListItemComponent,
  ModalComponent,
  ModalConfirmComponent,
  SteppedFormComponent,
  TableComponent,
} from "@decaf-ts/for-angular";
import { SampleEventFieldComponent } from "./plugins/sample-event-field.component";

/**
 * @description Runtime-pinned list of the for-angular dynamic components
 * @summary `@decaf-ts/for-angular` marks itself side-effect free even though its
 * components register with `NgxRenderingEngine` when their class is evaluated.
 * Production tree-shaking drops unreferenced exports, so the client pins every
 * `@Dynamic()` component constructor in this runtime value to keep the
 * registrations and the renderer's component map intact.
 * @type {Array<unknown>}
 * @const HARNESS_DYNAMIC_COMPONENTS
 * @category Client
 */
export const HARNESS_DYNAMIC_COMPONENTS: readonly unknown[] = [
  CardComponent,
  CrudFieldComponent,
  CrudFormComponent,
  DashboardComponent,
  EmptyStateComponent,
  FieldsetComponent,
  FileUploadComponent,
  FilterComponent,
  IconComponent,
  LayoutComponent,
  ListComponent,
  ListItemComponent,
  ModalComponent,
  ModalConfirmComponent,
  SteppedFormComponent,
  TableComponent,
  SampleEventFieldComponent,
];

/**
 * @description Injection token for the pinned dynamic-component list
 * @summary Provided by {@link appConfig} with {@link HARNESS_DYNAMIC_COMPONENTS}
 * so the runtime list survives tree-shaking and can be injected by the rendering
 * engine setup.
 * @type {InjectionToken<Array<unknown>>}
 * @const HARNESS_DYNAMIC_COMPONENTS_TOKEN
 * @category Client
 */
export const HARNESS_DYNAMIC_COMPONENTS_TOKEN = new InjectionToken<readonly unknown[]>(
  "HARNESS_DYNAMIC_COMPONENTS",
);
