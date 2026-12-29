import { ChangeDetectionStrategy, Component } from '@angular/core';
import { type CrudOperations, OperationKeys } from '@decaf-ts/db-decorators';
import { DcfContainerComponent, DcfFilterComponent, DcfListComponent } from '@decaf-ts/for-angular';
import { ProductModel } from './product.model';

/**
 * Host that type-checks the `list-with-filters` template fragment against the library source.
 * Copy `template.html` and the two fields; point them at your own model.
 */
@Component({
  selector: 'ui-block-list-with-filters',
  standalone: true,
  imports: [DcfContainerComponent, DcfFilterComponent, DcfListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template.html',
})
export class ListWithFiltersBlockComponent {
  readonly model = new ProductModel({});
  readonly operations: CrudOperations[] = [
    OperationKeys.READ,
    OperationKeys.CREATE,
    OperationKeys.UPDATE,
    OperationKeys.DELETE,
  ];

  createItem(): void {
    // open the form modal block, or navigate to the create route
  }
}
