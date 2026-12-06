/**
 * Expense reconciliation — match a list of known expenses (from an accounting
 * export `expenses.csv`) against the bank statement's debit transactions.
 *
 * For each expense we look for a debit whose amount matches to the cent within a
 * small date window (card postings can lag the receipt date by a few days); failing that,
 * within ±5 cents (a merchant that rounded the charge — flagged TBC); then a debit LARGER
 * than the expense (a receipt whose personal items were removed — TBC); then, only for
 * store-credit suppliers (Screwfix), a debit SMALLER than the expense (part paid from the
 * shop's credit account — TBC). A
 * matched transaction is tagged `category = EXPENSE_CATEGORY`; the returned report
 * lists every expense with a found / not-found flag (and where it matched), so an
 * accountant can see which expenses are missing from the bank.
 *
 * Pure + client-safe (no pdfjs/Gemini): the route parses/matches server-side; the
 * UI reuses the types + `expensesReportToCsv` for the download.
 */

import type { Transaction } from "./types"
import { toCents } from "./reconciliation"
import { csvCell } from "./verification"
import { SUPPLIER_ALIASES, type SupplierAlias } from "./supplier-aliases"
import { SUPPLIER_PAYMENT_TERMS, type PaymentTerm } from "./supplier-payment-terms"
import { SUPPLIER_STORE_CREDIT, type StoreCreditSupplier } from "./supplier-store-credit"
import { mainDescription } from "./description"

/**
 * The text a supplier name is matched against: the description's MAIN part only.
 * Revolut details ("To: Pelco Artane Limited, Dublin", references, IBANs) carry
 * place names and free text that collide with supplier names — measured on the
 * real case: "Centra Artane" matched a Pelco debit through "Artane". The report
 * still SHOWS the full description (`matchedDescription`).
 */
function matchText(tx: Transaction): string {
  return mainDescription(tx.description)
}

/** A day window (either side) within which a debit may match an expense's date. */
export const DEFAULT_WINDOW_DAYS = 7

/** A found match whose bank posting is more than this many days AFTER the receipt (or any
 * day before it) is flagged "to be confirmed" — the normal card lag is 0–3 days. */
export const TBC_MAX_LAG_DAYS = 3

/** Some merchants ROUND the charge (receipt 39.98, card charged 40.00). An expense with no
 * exact-amount match may still match a debit within this many cents — in a SECOND pass, so an
 * exact match always wins — and such a match is always TBC ("rounding: …"). */
export const ROUNDING_TOLERANCE_CENTS = 5

/* PARTIAL RECEIPTS: the expense tool's admins sometimes LOWER an expense's gross to strip
 * personal items (diesel receipt 100.00, 20.00 of cigarettes removed → expense 80.00), while
 * the bank still shows the full 100.00. In a THIRD pass, an expense still not found may match
 * a debit LARGER than it (beyond the rounding band). Always TBC ("partial receipt: …"). Never
 * the other way round: an expense LARGER than the debit stays not found.
 *
 * Without the amount as an anchor, the name + ±7-day rules alone were far too loose: checked
 * against the receipt photos of a real client, 18 of 24 partial matches were WRONG (place words
 * — "Spar / Inver Charleville" ↔ "DUNNES CHARLEV"; prefixes of longer words — "Petro" ↔
 * "PETROLEU"; ATM withdrawals; debits a week away; 15 claimed of a 50 debit). So a partial
 * candidate must ALSO pass `partialCandidateOk`: the supplier's BRAND word (its first
 * meaningful word) in the bank line, not an ATM withdrawal, posted 0–`TBC_MAX_LAG_DAYS` days
 * AFTER the receipt, and an unclaimed part ≤ `PARTIAL_MAX_UNCLAIMED_SHARE` of the debit (the
 * 6 genuine cases: 1–3 days, ≤ 20%). Measured: all 6 kept, wrong 18 → 4; the 4 left are the
 * same merchant the next day — indistinguishable without reading the receipt. */
export const PARTIAL_MAX_UNCLAIMED_SHARE = 0.25

/* STORE CREDIT: some shops (Screwfix) credit a RETURN to a customer credit account instead of
 * the card, and the next purchase spends that credit first — the card pays only the
 * difference, so the bank shows LESS than the receipt. For a supplier listed in
 * `supplier-store-credit.ts`, a FOURTH pass (after partial receipts) may match an expense still
 * not found to a debit SMALLER than it (beyond the rounding band). `storeCreditCandidateOk`:
 * the supplier's brand (or an alias) in the bank line, not an ATM withdrawal, posted
 * 0–`TBC_MAX_LAG_DAYS` days AFTER the receipt (the card payment is part of the same purchase;
 * every real Screwfix match posts +1…+3). No cap on the share paid from credit — any part can
 * be. The closest date wins; always TBC ("store credit: bank charged 13.85, receipt 16.95
 * (3.10 from store credit)"). Last pass, so it never takes a debit that is another expense's
 * exact, rounding or partial match (real case: a 16.95 receipt must not take the 13.85 debit
 * that is the exact match of the 13.85 receipt the day before). */

/** Marker category stamped on a debit matched to an expense. Deliberately NOT a member of
 * `CATEGORIES` (categorization.ts) — it marks provenance, not a kind of spending. Exported
 * because the route filters on it too (matched rows are excluded from the AI categorization
 * pass); a bare literal in two files would eventually drift. */
export const EXPENSE_CATEGORY = "Expenses"

/** The marker for a matched debit whose match is "to be confirmed" (`tbcReasonsFor`) — a
 * separate category so the accountant can filter the transaction table to just those. */
export const EXPENSE_TBC_CATEGORY = "Expenses TBC"

/** Is this category one of the expense-match markers? The route uses it to keep matched
 * rows out of the AI categorization pass (so a marker is never overwritten). */
export function isExpenseMarker(category?: string): boolean {
  return category === EXPENSE_CATEGORY || category === EXPENSE_TBC_CATEGORY
}

export interface Expense {
  supplier: string
  description: string
  category: string
  date: string // ISO YYYY-MM-DD
  amount: number // display value (major units)
  amountCents: number
  link?: string // optional URL to the expense (some exports carry a "link"/"url" column)
  raw?: string[] // this row's original cells, verbatim — so the export can reproduce the source CSV
  rawHeader?: string[] // the original header row, verbatim (shared across expenses) — for the export
}

export interface ExpenseMatch {
  expense: Expense
  found: boolean
  matchedDate?: string
  matchedAccount?: string
  matchedDescription?: string
  matchedDayGap?: number // SIGNED days from the expense date to the statement date (see `dayOffset`)
  matchedSourceFile?: string // the PDF the matched debit came from (when several were combined)
  matchedPage?: number // 1-based page of that PDF (deterministic parsers)
  matchedAmount?: number // the matched debit's amount (major units) — differs from the expense only on a rounding match
  tbc?: boolean // found but "to be confirmed" (see `tbcReasonsFor`); undefined when not found
  tbcReasons?: string[] // why, in plain words — shown on hover and in the export
}

export interface ExpenseReport {
  matches: ExpenseMatch[]
  total: number
  foundCount: number
  tbcCount: number // found matches flagged "to be confirmed"
}

/** One statement debit candidate, carrying its account label for the report. */
export interface MatchEntry {
  tx: Transaction
  account?: string
}

// --- CSV parsing ----------------------------------------------------------

/**
 * Split CSV text into rows of fields, honouring quoted fields (embedded commas /
 * newlines) and `""` escapes — the mirror of `csvCell`'s quoting.
 *
 * Exported (with the two cell helpers below) so the transactions-CSV importer
 * (`csv-import.ts`) can reuse the exact same reader — one CSV engine, not two.
 *
 * `delimiter` defaults to the comma our own exports use; the importer passes ";" or a
 * tab when a spreadsheet re-saved the file with its locale's list separator.
 */
export function parseCsvRows(text: string, delimiter = ","): string[][] {
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++ // skip the escaped quote
        } else {
          inQuotes = false
        }
      } else {
        field += c
      }
    } else if (c === '"') {
      inQuotes = true
    } else if (c === delimiter) {
      row.push(field)
      field = ""
    } else if (c === "\n") {
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else {
      field += c
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** Normalise a date cell to ISO YYYY-MM-DD. Accepts ISO and the day-first forms a
 * spreadsheet writes back (DD/MM/YYYY, DD.MM.YYYY, DD-MM-YYYY — Excel re-saves our ISO
 * dates in the locale's short-date format). Anything else is returned trimmed. */
export function normalizeDate(s: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`
  return s.trim()
}

/** Parse an amount cell into integer cents. Strips currency symbols + thousands
 * separators (dot-decimal / comma-thousands, as in the Irish/UK exports). */
export function amountToCents(s: string): number {
  const cleaned = s.replace(/[^0-9.\-]/g, "") // drop currency, commas, spaces
  if (!cleaned || cleaned === "-" || cleaned === ".") return 0
  return toCents(cleaned)
}

/**
 * Parse an `expenses.csv` (Supplier, Description, Category, Date, Amount, VAT…).
 * Columns are matched by header name (case-insensitive); extra columns are ignored.
 */
export function parseExpensesCsv(text: string): Expense[] {
  const rows = parseCsvRows(text).filter((r) => r.some((c) => c.trim() !== ""))
  if (rows.length < 2) return []
  const rawHeader = rows[0].map((h) => h.trim()) // original column names (for the export)
  const header = rawHeader.map((h) => h.toLowerCase()) // lower-cased, for matching only
  const col = (name: string) => header.findIndex((h) => h === name)
  const iSupplier = col("supplier")
  const iDescription = col("description")
  const iCategory = col("category")
  const iDate = col("date")
  const iAmount = col("amount")
  // The link column's exact name isn't fixed across exports — match on substring
  // (e.g. "Link", "URL", "Expense link", "Receipt URL"). First matching column wins.
  const iLink = header.findIndex((h) => h.includes("link") || h.includes("url"))
  const get = (r: string[], i: number) => (i >= 0 && i < r.length ? r[i].trim() : "")

  const expenses: Expense[] = []
  for (const r of rows.slice(1)) {
    const supplier = get(r, iSupplier)
    const description = get(r, iDescription)
    const amountStr = get(r, iAmount)
    if (!supplier && !description && !amountStr) continue // fully blank row
    const amountCents = amountToCents(amountStr)
    expenses.push({
      supplier,
      description,
      category: get(r, iCategory),
      date: normalizeDate(get(r, iDate)),
      amount: amountCents / 100,
      amountCents,
      link: get(r, iLink) || undefined,
      raw: r,
      rawHeader,
    })
  }
  return expenses
}

// --- Matching -------------------------------------------------------------

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(b) - Date.parse(a)) / 86_400_000
}

/** Is the bank date `txDate` at most `daysBefore` days before and at most `daysAfter` days
 * after the expense date? (Symmetric ±window normally; a late-paying supplier widens only
 * the AFTER side — see supplier-payment-terms.ts.) */
function withinRange(expenseDate: string, txDate: string, daysBefore: number, daysAfter: number): boolean {
  const de = Date.parse(expenseDate)
  const dt = Date.parse(txDate)
  if (Number.isNaN(de) || Number.isNaN(dt)) return false
  const diff = dt - de
  return diff >= -daysBefore * 86_400_000 && diff <= daysAfter * 86_400_000
}

/** The late-payment entry for this expense's supplier, if listed (fuzzy name match). */
function paymentTermFor(supplier: string, terms: PaymentTerm[]): PaymentTerm | undefined {
  return terms.find((t) => nameMatches(t.supplier, supplier))
}

/** Is this expense's supplier a store-credit shop (supplier-store-credit.ts, fuzzy name)? */
function hasStoreCredit(supplier: string, list: StoreCreditSupplier[]): boolean {
  return list.some((s) => nameMatches(s.supplier, supplier))
}

/**
 * SIGNED day offset from the expense date to the statement date: positive when the bank
 * posted AFTER the invoice (the usual card lag), negative when it posted before.
 * `undefined` if either date is unparseable.
 *
 * Deliberately separate from `daysBetween`, which is ABSOLUTE: `pickBest` wants the
 * distance (which candidate is closest), the report wants the direction (a debit dated
 * before its invoice is worth a second look). Rounded because only whole days are shown.
 */
function dayOffset(expenseDate: string, txDate: string): number | undefined {
  const a = Date.parse(expenseDate)
  const b = Date.parse(txDate)
  if (Number.isNaN(a) || Number.isNaN(b)) return undefined
  return Math.round((b - a) / 86_400_000)
}

/** Supplier words (>=4 chars) used as a tie-breaker against the bank description. */
function supplierTokens(supplier: string): string[] {
  return (supplier || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
}

// --- Fuzzy supplier-name matching (Tier 2) --------------------------------
// The bank line rarely equals the supplier name verbatim: it truncates
// ("Screwfix Blanchardstown" → "Screwfix", even "Screw"), abbreviates, and varies
// punctuation/spacing ("B&Q" ↔ "B & Q"). A plain `includes` is too rigid, so we
// match on cleaned/collapsed forms. A light local cleaner (not categorization.ts's
// `normalizeDescription`) keeps this module free of the Gemini import chain.

/** Generic words that carry no brand signal — dropped from the supplier so a lone
 * "Ltd"/"Station"/"Ireland" can never trigger a name match (they collide across
 * unrelated merchants: "… Service Station" ↔ "Circle K Gas Station"; "… Ireland" ↔
 * "LIDL IRELAND"). Entity suffixes, retail/fuel nouns, and country/generic terms. */
const NAME_STOPWORDS = new Set([
  // entity / legal
  "ltd",
  "limited",
  "plc",
  "llc",
  "inc",
  "co",
  "company",
  "group",
  "holdings",
  "ulc",
  "dac",
  "ta",
  // retail / fuel / generic nouns
  "service",
  "services",
  "shop",
  "store",
  "retail",
  "station",
  "garage",
  "filling",
  "fuel",
  "mart",
  "market",
  "supermarket",
  "express",
  "outlet",
  "village",
  "centre",
  "center",
  "direct",
  "online",
  "sales",
  "insurance",
  "motor",
  "motors",
  "motorway",
  // country / filler
  "ireland",
  "irl",
  "the",
  "and",
])

/** Split into lowercased alphanumeric words, dropping pure-number tokens (refs, card
 * masks, POS codes collapse to noise that never matches a brand word). */
function wordsOf(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0 && !/^\d+$/.test(w))
}

/**
 * Does the bank `description` fuzzily contain the `supplier` name? Two rules, EITHER:
 *   1. Token prefix (min 4 chars, either direction) — truncation/normal brands
 *      (screwfix↔screw, "Screwfix Blanchardstown"↔screwfix, tesco↔"tesco express").
 *   2. Short-brand word-boundary n-gram — the collapsed supplier (≥2 chars) equals the
 *      collapsed join of 1–4 ADJACENT description words (B&Q "bq" == "b"+"q"; also with generic words dropped, "PTRS Limited" == "P T R S"). Using a
 *      word boundary (not a raw substring) avoids "EE" matching inside "coffee".
 * A supplier with no signal (no strong token AND collapsed < 2) never matches.
 */
export function nameMatches(supplier: string, description: string): boolean {
  const supWords = wordsOf(supplier)
  const supStrong = supWords.filter((w) => w.length >= 3 && !NAME_STOPWORDS.has(w))
  const supCollapsed = supWords.join("")
  if (supStrong.length === 0 && supCollapsed.length < 2) return false

  const descWords = wordsOf(description)

  // Rule 1 — token prefix, ≥4 char overlap, either direction.
  for (const sw of supStrong) {
    for (const dw of descWords) {
      const shorter = Math.min(sw.length, dw.length)
      if (shorter >= 4 && (sw.startsWith(dw) || dw.startsWith(sw))) return true
    }
  }

  // Rule 2 — short brand: collapsed supplier equals a 1–4 adjacent-word join. Tried both
  // with and without generic words, so "B&Q Ireland" ↔ "B & Q" and "PTRS Limited" ↔
  // "P T R S" match just like a bare "B&Q" ↔ "B & Q".
  const supCore = supWords.filter((w) => !NAME_STOPWORDS.has(w)).join("")
  for (const target of new Set([supCollapsed, supCore])) {
    if (target.length < 2) continue
    for (let i = 0; i < descWords.length; i++) {
      let gram = ""
      for (let n = 0; n < 4 && i + n < descWords.length; n++) {
        gram += descWords[i + n]
        if (gram === target) return true
        if (gram.length > target.length) break
      }
    }
  }

  return false
}

// --- Supplier aliases (Tier 3) --------------------------------------------
// A supplier the bank shows under a different name entirely ("CSS LTD" ↔ "CITYSAWSERVICE")
// is linked by the developer-maintained list in `supplier-aliases.ts`.

/** Does `phrase` appear in `description` as whole ADJACENT words (spacing/punctuation
 * ignored)? Stricter than `nameMatches` on purpose: an alias is a specific bank name, so
 * "AIC PAINTS" must not match "PAT MCDONNELL PAINTS" on the shared "paints". */
function bankPhraseIn(phrase: string, description: string): boolean {
  const target = wordsOf(phrase).join("")
  if (target.length < 2) return false
  const descWords = wordsOf(description)
  for (let i = 0; i < descWords.length; i++) {
    let gram = ""
    for (let j = i; j < descWords.length && gram.length < target.length; j++) {
      gram += descWords[j]
      if (gram === target) return true
    }
  }
  return false
}

/** Supplier name check used by `matchExpenses`: the fuzzy `nameMatches`, or else one of
 * the supplier's aliases appears in the bank line. */
export function supplierMatches(
  supplier: string,
  description: string,
  aliases: SupplierAlias[] = SUPPLIER_ALIASES,
): boolean {
  if (nameMatches(supplier, description)) return true
  return aliases.some(
    (a) => nameMatches(a.supplier, supplier) && a.bank.some((b) => bankPhraseIn(b, description)),
  )
}

// --- Partial receipts: the stricter rules (see PARTIAL_MAX_UNCLAIMED_SHARE) ----------

/** Lowercased words with apostrophes REMOVED first, so "Daly's" → "dalys" (as the bank
 * writes it, "DALYS SUPERVAL") rather than "daly" + "s". */
function brandWords(text: string): string[] {
  return wordsOf((text || "").replace(/['’]/g, ""))
}

/** Does the bank line carry the supplier's BRAND — its first meaningful word (not a
 * `NAME_STOPWORDS` word, ≥ 2 chars)? Either the same word, or the bank's truncation of it
 * (≥ 4 chars: "SUPERVAL" for "supervalu"). Stricter than `nameMatches` on purpose: any later
 * word is often a PLACE ("Spar / Inver Charleville" must not match "DUNNES CHARLEV"), and a
 * bank word LONGER than the brand is another name ("petro" ≠ "PETROLEU"). */
function brandMatches(supplier: string, description: string): boolean {
  const brand = brandWords(supplier).find((w) => w.length >= 2 && !NAME_STOPWORDS.has(w))
  if (!brand) return false
  return brandWords(description).some((d) => d === brand || (d.length >= 4 && brand.startsWith(d)))
}

/** A cash withdrawal is never the card payment of a receipt. */
function isAtmWithdrawal(description: string): boolean {
  return /^\s*atm\b/i.test(description || "")
}

/** Every extra rule a PARTIAL candidate must pass (on top of: unused, larger than the
 * expense beyond the rounding band). A late-payment supplier keeps its own after-window. */
function partialCandidateOk(
  expense: Expense,
  tx: Transaction,
  term: PaymentTerm | undefined,
  aliases: SupplierAlias[],
): boolean {
  const debitCents = toCents(tx.debit ?? 0)
  const unclaimed = debitCents - expense.amountCents
  const maxAfter = term ? Math.max(TBC_MAX_LAG_DAYS, term.maxDaysAfter) : TBC_MAX_LAG_DAYS
  return (
    !isAtmWithdrawal(matchText(tx)) &&
    withinRange(expense.date, tx.date, 0, maxAfter) &&
    unclaimed <= debitCents * PARTIAL_MAX_UNCLAIMED_SHARE &&
    brandOrAliasMatches(expense, tx, aliases)
  )
}

/** Every extra rule a STORE-CREDIT candidate must pass (on top of: supplier listed in
 * supplier-store-credit.ts, unused, smaller than the expense beyond the rounding band). */
function storeCreditCandidateOk(expense: Expense, tx: Transaction, aliases: SupplierAlias[]): boolean {
  return (
    !isAtmWithdrawal(matchText(tx)) &&
    withinRange(expense.date, tx.date, 0, TBC_MAX_LAG_DAYS) &&
    brandOrAliasMatches(expense, tx, aliases)
  )
}

/** The strict name check of the partial and store-credit passes: the supplier's BRAND word
 * in the bank line (`brandMatches`), or one of its developer-listed aliases. */
function brandOrAliasMatches(expense: Expense, tx: Transaction, aliases: SupplierAlias[]): boolean {
  const desc = matchText(tx)
  if (brandMatches(expense.supplier, desc)) return true
  return aliases.some((a) => nameMatches(a.supplier, expense.supplier) && a.bank.some((b) => bankPhraseIn(b, desc)))
}

/** Of several in-window candidates, prefer the smallest amount difference (only differs on
 * the rounding pass), then one whose description contains the supplier, then the closest
 * date, then a deterministic order. With `preferDate` (the partial-receipt and store-credit
 * passes) the closest date comes FIRST: there the amount difference is the stripped personal
 * part / the credit spent, unknown in advance, so a smaller gap is no evidence — the
 * receipt's own day is. */
function pickBest(expense: Expense, candidates: MatchEntry[], preferDate = false): MatchEntry {
  const tokens = supplierTokens(expense.supplier)
  const supplierMiss = (e: MatchEntry) => {
    const desc = matchText(e.tx).toLowerCase()
    return tokens.some((w) => desc.includes(w)) ? 0 : 1
  }
  const centsOff = (e: MatchEntry) => Math.abs(toCents(e.tx.debit ?? 0) - expense.amountCents)
  const dateOff = (e: MatchEntry) => daysBetween(expense.date, e.tx.date)
  return [...candidates].sort((x, y) => {
    if (preferDate) {
      const dd = dateOff(x) - dateOff(y)
      if (dd !== 0) return dd
    }
    const co = centsOff(x) - centsOff(y)
    if (co !== 0) return co
    const sm = supplierMiss(x) - supplierMiss(y)
    if (sm !== 0) return sm
    const dd = dateOff(x) - dateOff(y)
    if (dd !== 0) return dd
    return (
      (x.tx.date ?? "").localeCompare(y.tx.date ?? "") ||
      matchText(x.tx).localeCompare(matchText(y.tx))
    )
  })[0]
}

/**
 * Match each expense to a statement debit. A match requires ALL THREE: the **exact**
 * cent amount (or, in a second pass for expenses still not found, within
 * ±`ROUNDING_TOLERANCE_CENTS` — always TBC "rounding"; in a third pass, a debit LARGER than
 * the expense — a receipt whose personal part was removed — always TBC "partial receipt"; in a
 * fourth pass, only for a store-credit supplier (`supplier-store-credit.ts`), a debit SMALLER
 * than the expense — part paid from the shop's credit account — always TBC "store credit"), the **supplier name** present in the bank description (fuzzy `nameMatches`,
 * or a developer-listed alias — `supplierMatches` / `supplier-aliases.ts`),
 * and a date **within ±windowDays** (default ±7). One-to-one; MUTATES the matched
 * transaction's `category` to `EXPENSE_CATEGORY` (or `EXPENSE_TBC_CATEGORY` when the match is
 * to be confirmed) — but ONLY when the row has no category
 * yet. On the PDF path that is every row (matching runs before categorization), so matched
 * debits get the marker as before; on a re-imported CSV/Excel the user's hand-typed
 * categories are real data and must not be erased by a marker — the match itself is still
 * reported in the returned report. Requiring the name removes coincidental same-amount
 * matches to a different merchant (e.g. a €X expense won't match an unrelated €X
 * transfer/ATM withdrawal); an expense with no name-confirmed debit is left "not found"
 * for the accountant to review.
 */
export function matchExpenses(
  expenses: Expense[],
  entries: MatchEntry[],
  opts: {
    windowDays?: number
    aliases?: SupplierAlias[]
    paymentTerms?: PaymentTerm[]
    storeCredit?: StoreCreditSupplier[]
  } = {},
): ExpenseReport {
  const windowDays = opts.windowDays ?? DEFAULT_WINDOW_DAYS
  const aliases = opts.aliases ?? SUPPLIER_ALIASES
  const paymentTerms = opts.paymentTerms ?? SUPPLIER_PAYMENT_TERMS
  const storeCredit = opts.storeCredit ?? SUPPLIER_STORE_CREDIT

  // Index debit entries by their cent amount (a debit is used at most once).
  const byCents = new Map<number, MatchEntry[]>()
  for (const e of entries) {
    const cents = toCents(e.tx.debit ?? 0)
    if (cents <= 0) continue
    const arr = byCents.get(cents)
    if (arr) arr.push(e)
    else byCents.set(cents, [e])
  }

  const used = new Set<MatchEntry>()
  const matches: ExpenseMatch[] = expenses.map((expense) => ({ expense, found: false }))

  // Try to match matches[i] against the debits at the given cent amounts. Same rules on
  // every pass: unused, in the date window, supplier name confirmed.
  const tryMatch = (i: number, centsList: number[], kind: "exact" | "rounding" | "partial" | "store-credit") => {
    const expense = matches[i].expense
    // A late-paying supplier (supplier-payment-terms.ts) may be charged up to
    // `maxDaysAfter` days after the receipt; the BEFORE side never widens.
    const term = paymentTermFor(expense.supplier, paymentTerms)
    const daysAfter = term ? Math.max(windowDays, term.maxDaysAfter) : windowDays
    const candidates = centsList
      .flatMap((c) => byCents.get(c) ?? [])
      .filter(
        (e) =>
          !used.has(e) &&
          (kind === "partial"
            ? partialCandidateOk(expense, e.tx, term, aliases)
            : kind === "store-credit"
              ? storeCreditCandidateOk(expense, e.tx, aliases)
              : withinRange(expense.date, e.tx.date, windowDays, daysAfter) &&
                supplierMatches(expense.supplier, matchText(e.tx), aliases)),
      )
    if (candidates.length === 0) return
    const best = pickBest(expense, candidates, kind === "partial" || kind === "store-credit")
    used.add(best)
    const gap = dayOffset(expense.date, best.tx.date)
    const bankCents = toCents(best.tx.debit ?? 0)
    const tbcReasons = tbcReasonsFor(gap, candidates.length, !!term)
    const money = (c: number) => (c / 100).toFixed(2)
    if (kind === "rounding")
      tbcReasons.unshift(`rounding: bank charged ${money(bankCents)}, receipt ${money(expense.amountCents)}`)
    if (kind === "partial")
      tbcReasons.unshift(
        `partial receipt: bank charged ${money(bankCents)}, expense ${money(expense.amountCents)} (${money(bankCents - expense.amountCents)} not claimed)`,
      )
    if (kind === "store-credit")
      tbcReasons.unshift(
        `store credit: bank charged ${money(bankCents)}, receipt ${money(expense.amountCents)} (${money(expense.amountCents - bankCents)} from store credit)`,
      )
    if (!best.tx.category) {
      best.tx.category = tbcReasons.length > 0 ? EXPENSE_TBC_CATEGORY : EXPENSE_CATEGORY
      best.tx.categoryByAi = false
    }
    matches[i] = {
      expense,
      found: true,
      matchedDate: best.tx.date,
      matchedAccount: best.account,
      matchedDescription: best.tx.description,
      matchedDayGap: gap,
      matchedSourceFile: best.tx.sourceFile,
      matchedPage: best.tx.page,
      matchedAmount: bankCents / 100,
      tbc: tbcReasons.length > 0,
      tbcReasons,
    }
  }

  // Pass 1: exact amount. Pass 2 (only for expenses still not found): within
  // ±ROUNDING_TOLERANCE_CENTS — a merchant that rounded the charge. Two passes so a rounding
  // match of an EARLIER expense can never take the debit that is a LATER expense's exact match.
  matches.forEach((m, i) => {
    if (m.expense.amountCents > 0) tryMatch(i, [m.expense.amountCents], "exact")
  })
  matches.forEach((m, i) => {
    if (m.found || m.expense.amountCents <= 0) return
    const near: number[] = []
    for (let d = 1; d <= ROUNDING_TOLERANCE_CENTS; d++) near.push(m.expense.amountCents - d, m.expense.amountCents + d)
    tryMatch(i, near, "rounding")
  })
  // Pass 3 (partial receipts, see the note under ROUNDING_TOLERANCE_CENTS): a debit LARGER
  // than the expense, beyond the rounding band. Last, so it never takes a debit that is
  // another expense's exact or rounding match.
  const allCents = [...byCents.keys()]
  matches.forEach((m, i) => {
    if (m.found || m.expense.amountCents <= 0) return
    const min = m.expense.amountCents + ROUNDING_TOLERANCE_CENTS
    tryMatch(i, allCents.filter((c) => c > min), "partial")
  })
  // Pass 4 (store credit, see the note under PARTIAL_MAX_UNCLAIMED_SHARE): only for a
  // store-credit supplier, a debit SMALLER than the expense, beyond the rounding band — part of
  // the purchase was paid from the shop's credit account. Last, so it never takes a debit that
  // is another expense's exact, rounding or partial match.
  matches.forEach((m, i) => {
    if (m.found || m.expense.amountCents <= 0 || !hasStoreCredit(m.expense.supplier, storeCredit)) return
    const max = m.expense.amountCents - ROUNDING_TOLERANCE_CENTS
    tryMatch(i, allCents.filter((c) => c < max), "store-credit")
  })

  const foundCount = matches.filter((m) => m.found).length
  const tbcCount = matches.filter((m) => m.tbc).length
  return { matches, total: expenses.length, foundCount, tbcCount }
}

/**
 * Why a FOUND match is "to be confirmed" (empty = certain). Calibrated on the real cases:
 * 216 of 220 matches post 0–3 days after the receipt, so anything outside that, or a pick
 * between several equally valid debits, is worth a human look. Name strength is NOT a
 * signal (tested: matches on a secondary word were all correct) and alias matches are
 * developer-verified, so neither is flagged.
 */
function tbcReasonsFor(gap: number | undefined, candidateCount: number, latePayer = false): string[] {
  const reasons: string[] = []
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`
  if (gap != null && gap < 0) reasons.push(`bank posted ${days(-gap)} before the receipt`)
  else if (gap != null && gap > TBC_MAX_LAG_DAYS)
    // A late-payment supplier's long delay is expected, but the user wants every such
    // match reviewed — so it stays TBC, with the reason saying why the delay was allowed.
    reasons.push(`bank posted ${days(gap)} after the receipt${latePayer ? " (late-payment supplier)" : ""}`)
  if (candidateCount > 1) reasons.push(`${candidateCount} possible debits — closest date picked`)
  return reasons
}

// --- Export ---------------------------------------------------------------

/**
 * Export the ORIGINAL expenses.csv verbatim (every column, incl. VAT and the link column
 * under its own original name) with nine columns appended: Found, TBC (TRUE for a found
 * match to confirm, empty otherwise), TBC reason, Days difference (signed gap from the
 * expense date to the bank posting), Matched account, Matched date, Matched description (the
 * bank line it matched), Matched amount (the debit's amount), Source (file + page of the
 * matched debit).
 * The source rows/columns are never mutated, except that a source column already named like
 * a report column (a previous report fed back in) is overwritten in place rather than
 * duplicated (see `expensesReportRows`). (The single "Matched" cell is a UI-only
 * presentation; the export keeps account and date as separate columns for spreadsheet use.)
 *
 * "Days difference" sits right BEFORE "Matched account" (user decision 2026-12-06) and is
 * written as a PLAIN signed integer (1, 0, -4) — no "+" prefix, ASCII hyphen — so a
 * spreadsheet reads the cell as a number. The UI's "+1" is presentation only.
 */
export function expensesReportToCsv(report: ExpenseReport): string {
  const { header, rows } = expensesReportRows(report)
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n")
}

/**
 * The report as plain rows (header + one row per expense, every cell a string) — the
 * single source for BOTH exports: `expensesReportToCsv` quotes and joins them, the Excel
 * export (`lib/core/excel.ts`) types them into cells. Kept separate so the two files can
 * never drift in columns or order.
 */
export const REPORT_COLUMNS = [
  "Found",
  "TBC",
  "TBC reason",
  "Days difference",
  "Matched account",
  "Matched date",
  "Matched description",
  "Matched amount",
  "Source",
] as const
export type ReportColumn = (typeof REPORT_COLUMNS)[number]

/** Earlier names of a report column (lower-case). A previous report fed back in that still
 * carries one has it overwritten in place AND renamed — "Days" was the day gap's name in
 * reports exported before 2026-12-06. */
const LEGACY_REPORT_NAMES: Record<string, ReportColumn> = { days: "Days difference" }

/**
 * `reportIndex` gives each report column's position in `header`, for the Excel typing.
 *
 * Re-running a PREVIOUS report: the source file may already carry the report columns
 * (e.g. the user pasted back an exported report). A source column whose name equals a
 * report column (trimmed, case-insensitive) is OVERWRITTEN in place with the fresh value,
 * never duplicated (an earlier name of a report column — `LEGACY_REPORT_NAMES` — counts as that
 * column, and is renamed). A report-column name with a number on the end ("Found2", "Source 3"),
 * which Excel tables give a duplicate header, is dropped when the base name is also
 * present, so an earlier duplicate is cleaned up too. Any other column stays verbatim.
 */
export function expensesReportRows(report: ExpenseReport): {
  header: string[]
  rows: string[][]
  reportIndex: Record<ReportColumn, number>
} {
  const originalHeader = report.matches[0]?.expense.rawHeader ?? []
  const norm = (h: string) => h.trim().toLowerCase()
  const reportByName = new Map<string, ReportColumn>([
    ...REPORT_COLUMNS.map((c): [string, ReportColumn] => [c.toLowerCase(), c]),
    ...Object.entries(LEGACY_REPORT_NAMES),
  ])
  const present = new Set(originalHeader.map(norm))
  // Excel's renamed duplicate of a report column: base name + digits, base also present.
  const isStaleCopy = (h: string) => {
    const m = /^(.*?)\s*\d+$/.exec(norm(h))
    return !!m && reportByName.has(m[1]) && present.has(m[1])
  }

  // Source columns kept (in order); a report-named one is reused for that report column.
  const kept: number[] = []
  const reportIndex = {} as Record<ReportColumn, number>
  const header: string[] = []
  originalHeader.forEach((h, i) => {
    if (isStaleCopy(h)) return
    const rc = reportByName.get(norm(h))
    if (rc && reportIndex[rc] !== undefined) return // the same report column twice: keep the first
    if (rc) reportIndex[rc] = header.length
    kept.push(i)
    header.push(rc ?? h)
  })
  for (const c of REPORT_COLUMNS) {
    if (reportIndex[c] === undefined) {
      reportIndex[c] = header.length
      header.push(c)
    }
  }

  const rows = report.matches.map((m) => {
    const source =
      m.found && m.matchedSourceFile
        ? `${m.matchedSourceFile}${m.matchedPage != null ? `, page ${m.matchedPage}` : ""}`
        : ""
    const values: Record<ReportColumn, string> = {
      Found: m.found ? "found" : "not found",
      TBC: m.found && m.tbc ? "TRUE" : "", // only matches to confirm are marked; everything else stays blank
      "TBC reason": (m.tbcReasons ?? []).join("; "),
      "Matched account": m.matchedAccount ?? "",
      "Days difference": m.found && m.matchedDayGap != null ? String(m.matchedDayGap) : "",
      "Matched date": m.matchedDate ?? "",
      "Matched description": m.matchedDescription ?? "",
      // The debit actually matched — differs from the expense on a rounding / partial match.
      "Matched amount": m.found && m.matchedAmount != null ? m.matchedAmount.toFixed(2) : "",
      Source: source,
    }
    // A short source row reads as blank cells, so every column stays aligned.
    const original = m.expense.raw ?? []
    const row = kept.map((i) => original[i] ?? "")
    while (row.length < header.length) row.push("")
    for (const c of REPORT_COLUMNS) row[reportIndex[c]] = values[c]
    return row
  })
  return { header, rows, reportIndex }
}
