import { Pipe, type PipeTransform, inject } from "@angular/core";
import { I18nLoader } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";

/**
 * @description Translate pipe accepting interpolation parameters
 * @summary Mirrors `DecafTranslatePipe` (including report-mode raw keys) while
 * exposing the parameter argument its typings omit.
 * @class TranslateParamsPipe
 * @category Client
 */
@Pipe({ name: "translateParams", pure: false, standalone: true })
export class TranslateParamsPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  /**
   * @description Translates a key with interpolation parameters
   * @param {string} value - the translation key.
   * @param {Record<string, unknown>} [params] - interpolation parameters.
   * @return {string} the translated string or the raw key when translations are disabled.
   */
  transform(value: string, params?: Record<string, unknown>): string {
    if (!value?.length) return value;
    if (!I18nLoader.enabled) return value;
    return this.translate.instant(value, params);
  }
}
