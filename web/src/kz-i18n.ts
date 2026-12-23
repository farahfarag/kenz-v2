// KENZ-I18N-PASS: this file used to run a second DOM pass of its own, on top of the one in i18n.ts.
// It only ever went Arabic -> English and it did not remember the Arabic it replaced, so switching
// back to Arabic left English on screen (the orders row kept "Details", "Invoice", "EGP"). Its table
// now lives in kz-i18n-table.ts and the one pass in i18n.ts translates from it and restores the Arabic
// on the way back. This module stays only so the old import in main.tsx keeps working.
import { KZ_TABLE } from './kz-i18n-table'

export { KZ_TABLE }
export function startI18nPass() { /* the single pass lives in i18n.ts */ }
