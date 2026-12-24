import { Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/**
 * Credits with the separators of the dashboard language: 4997.43 -> "4.997,43" (it), "4,997.43" (en).
 * The server keeps 4 decimals; `digits` shown, 2 by default, up to `maxDigits` when given.
 * Used also for the other numbers of the credits pages (tokens, calls, USD costs).
 */
// The TS lib typings do not include the ES2023 string values of useGrouping ('always'); the runtime accepts them
const GROUPING_ALWAYS = 'always' as unknown as boolean;

@Pipe({
  name: 'credits',
  standalone: true
})
export class CreditsPipe implements PipeTransform {

  constructor(private translate: TranslateService) { }

  transform(value: number | null | undefined, digits = 2, maxDigits = digits): string {
    if (value === null || value === undefined || isNaN(Number(value))) {
      return '-';
    }
    const lang = this.translate.currentLang || this.translate.defaultLang || 'en';
    try {
      // 'always' forces the group separator: some languages (es) do not group 4-digit numbers (7085 -> "7085")
      return new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: maxDigits, useGrouping: GROUPING_ALWAYS }).format(Number(value));
    } catch (err) {
      return Number(value).toFixed(digits);
    }
  }
}
