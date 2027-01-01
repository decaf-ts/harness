/**
 * @module harness-core/ui/components/folder-field/theme
 * @description Tailwind class slots of the folder field.
 * @summary The field itself is the library `ngx-decaf-folder-input`, styled by the kit through its
 * own theme, so this map carries only the wrapper layout.
 */

/**
 * @description Tailwind class slots rendered by the folder field
 * @property {string} root - Wrapper column holding the library folder input.
 * @interface IFolderFieldTheme
 * @memberOf module:harness-core/ui/components/folder-field/theme
 */
export interface IFolderFieldTheme {
  readonly root: string;
}

/**
 * @description Tailwind classes consumed by the folder field template
 * @const folderFieldTheme
 * @type {IFolderFieldTheme}
 * @memberOf module:harness-core/ui/components/folder-field/theme
 */
export const folderFieldTheme = {
  root: "flex min-w-0 flex-col",
} as const satisfies IFolderFieldTheme;
