/**
 * C3 regression guard: runs the moved at-file `utils.spec.ts` cases under Jest.
 * The moved spec uses only the Jest globals (`describe`, `it`, `expect`), so
 * importing it here runs all 23 cases without a second copy.
 */
import "../../../../src/ui/files/utils.spec";
