/**
 * Transaction descriptions with DETAIL parts.
 *
 * Some statements print more than the one-line description: Revolut puts the
 * counterparty ("To: …" / "From: …"), the reference, the card, the fee and the FX
 * rate on small lines under each transaction. The parser keeps ALL of it in the one
 * Description column, as `main · detail · detail`, because that is the information
 * an accountant otherwise has to open the PDF for (e.g. WHICH Revolut user a
 * "Transfer to a Revolut user" went to).
 *
 * Logic that groups or classifies transactions (categorization rules, the merchant
 * key used for AI dedupe and category propagation) must look only at the MAIN part:
 * references and transaction ids are unique per row, and a "Fee: €0.10" detail must
 * not turn a grocery purchase into a fee. `mainDescription` gives that part back,
 * also after a CSV/Excel round trip, since the separator survives in the exported
 * text. Pure and client-safe.
 */

/** Joins the main description and each detail part. */
export const DETAIL_SEPARATOR = " · "

/** The main part of a description: everything before the first detail separator
 * (the whole text when there are no details — every non-Revolut bank). */
export function mainDescription(description: string): string {
  const d = description || ""
  const i = d.indexOf(DETAIL_SEPARATOR)
  return i < 0 ? d : d.slice(0, i)
}
