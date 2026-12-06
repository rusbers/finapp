/**
 * Store-credit suppliers for expense matching — DEVELOPER-MAINTAINED, extended on demand.
 *
 * Some shops keep a credit account per customer: a RETURN is not refunded to the card but
 * credited there, and the next purchase spends that credit first — the card pays only the
 * difference. The receipt shows the full purchase while the bank shows LESS (Screwfix:
 * receipt 16.95, card charged 13.85, 3.10 from store credit). Normally an expense larger
 * than the bank debit is never matched (lib/core/expenses.ts); for a supplier listed here a
 * FOURTH pass may match it to a smaller debit — same brand in the bank line, posted 0–3 days
 * after the receipt, no ATM withdrawal — and the match is ALWAYS TBC
 * ("store credit: bank charged 13.85, receipt 16.95 (3.10 from store credit)").
 *
 * A purchase paid ENTIRELY from credit has no bank debit at all and stays "not found".
 *
 * How to add one:
 *   - `supplier`: the name as it appears on the receipt / in expenses.csv. Matched fuzzily
 *     (same rules as the normal name check), so "Screwfix" covers "Screwfix",
 *     "Screwfix Blanchardstown", "Screwfix Ireland Ltd".
 *   - `note`: how the credit system was confirmed — so the next person can trust it.
 * Only add a supplier whose store-credit scheme is confirmed; then run `npm run test:expenses`.
 *
 * Pure data, no imports — this module is bundled into both the server route and the browser.
 */

export interface StoreCreditSupplier {
  supplier: string
  note?: string
}

export const SUPPLIER_STORE_CREDIT: StoreCreditSupplier[] = [
  {
    supplier: "Screwfix",
    note: "Returns go to a Screwfix credit account; the next purchase uses it and the card pays only the difference (founder, 2026-12-06).",
  },
]
