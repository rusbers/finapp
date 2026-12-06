/**
 * Deterministic parser for Revolut statements.
 *
 * Instead of asking an AI to read the PDF, we read the text with its exact
 * positions (x/y) and map each value to a column by its X anchor. This is 100%
 * consistent (same input → same output) on Revolut's fixed layout.
 *
 * Column grid (PDF points, measured from real statements):
 *   - Date         : left-aligned, x0 ≈ 43
 *   - Description  : left-aligned, x0 ≈ 125
 *   - Money out    : left-aligned, x0 ≈ 335  (debit)
 *   - Money in     : left-aligned, x0 ≈ 417  (credit)
 *   - Balance      : right-aligned, x1 ≈ 556
 *
 * These anchors are measured on Revolut's usual ~595pt-wide (A4) page. Revolut
 * also issues a NARROWER template (560pt) whose layout is identical but whose
 * columns all sit proportionally further left. `extractTokens` normalizes every
 * token's X to the reference width below, so one set of anchors covers both.
 *
 * Hierarchy by font size:
 *   - size ≈ 8.2  → a MAIN row (one transaction)
 *   - size ≈ 4.5  → a sub-row (counterparty / reference / card / fee / FX rate /
 *                   IBAN / transaction id) belonging to the row above
 *
 * Key rules (learned from the real statements):
 *   1. A transaction's amounts come ONLY from its MAIN row. Sub-rows repeat the
 *      net amount in the debit column — ignore sub-row amounts.
 *   2. FX transactions keep the EUR amount on the MAIN row; the original-currency
 *      amount (e.g. "72.00 MDL") sits on a sub-row WITHOUT a € sign — ignore it.
 *   2b. Sub-rows DO contribute TEXT: everything printed in the Description column
 *      under a transaction is appended to its description as `main · detail · …`
 *      (DETAIL_SEPARATOR). That is where Revolut prints WHO a transfer went to
 *      ("Reference: To ANGELA IORDAN" under "Transfer to a Revolut user"), the
 *      merchant's full name/city, the IBAN, the fee and the FX rate. A long
 *      description that wraps onto a second main-size line is joined back too. This
 *      is text only — never an amount (see `attachDetailLine`).
 *   3. Informational tail sections ("Inapoiate"/"Reverted", etc.) have NO Balance
 *      column, so their rows are skipped automatically (a transaction needs a
 *      Balance token at x1 ≈ 556). They are NOT a stop: a full-year statement can
 *      concatenate several periods (each "Balance summary" + table + Reverted tail),
 *      chained by balance. We only hard-stop at the savings/vault sub-statement.
 */

import type { StatementData, Transaction } from "./types"
import { loadPdfjs } from "./pdf-loader"
import { DETAIL_SEPARATOR } from "./description"

// --- Column anchors (PDF points) and tolerances ---
const X_DEBIT = 335 // money out, left-aligned (match on x0)
const X_CREDIT = 417 // money in, left-aligned (match on x0)
const X1_BALANCE = 556 // balance, right-aligned (match on x1)
const X_SUMMARY = 253 // "Sold inițial" column, present ONLY on per-section summary rows
const X_TOL = 6
/** Page width the anchors above were measured on; X is normalized to it. */
const REF_PAGE_WIDTH = 595

const MAIN_ROW_MIN_SIZE = 7 // size >= 7 → main row; below → sub-row
const Y_TOL = 3 // tokens within this Y distance are the same line
/** Description column starts here (header "Descriere"/"Description" at x0 ≈ 125). */
const X_DESC_MIN = 120

// --- Detail lines (text under a transaction), measured on the real corpus ---
/** Detail sub-rows are ~4.5pt. The footer's legal text is 6.2pt — never a detail. */
const DETAIL_MAX_SIZE = 5.5
/** Y step from the previous line of the same transaction: main → first sub-row
 * ≈ 7.4pt, sub-row → sub-row ≈ 5.2pt. A bigger gap is not part of this transaction. */
const DETAIL_MAX_GAP = 9
/** A long main description wraps onto a second main-size line ≈ 12.4pt lower. */
const WRAP_MAX_GAP = 14
/** A detail line that wrapped ends at the column's right edge (x1 ≈ 317–330). A
 * long line that did NOT wrap can still end close to it (≈ 301), so the next line
 * must also not open a field of its own (`startsNewDetailField`). */
const DETAIL_WRAP_X1 = 312

interface Token {
  text: string
  x0: number
  x1: number
  y: number // baseline Y (top-down, normalized so smaller = higher on page)
  size: number
}

interface Line {
  y: number
  size: number // representative font size of the line
  tokens: Token[] // sorted left-to-right
  isMain: boolean
}

/** One PDF page's tokens, tagged with its 1-based page number (for the Source column). */
interface PageTokens {
  page: number
  tokens: Token[]
}

/**
 * Parse a money token to a number, handling BOTH number formats Revolut prints:
 *   - English style:  "1,234.56" / "€200.00"  (comma = thousands, dot = decimal)
 *   - European style: "1.234,56" / "111,24€"  (dot = thousands, comma = decimal)
 * Rule: the RIGHTMOST separator is the decimal point; any earlier separators are
 * thousands grouping. (Revolut always prints 2 decimals, so this is unambiguous.)
 */
function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[^0-9.,-]/g, "")
  if (cleaned === "" || cleaned === "-" || cleaned === "." || cleaned === ",") return null

  const lastDot = cleaned.lastIndexOf(".")
  const lastComma = cleaned.lastIndexOf(",")
  let normalized = cleaned
  if (lastDot >= 0 || lastComma >= 0) {
    const decimalSep = lastDot > lastComma ? "." : ","
    const thousandsSep = decimalSep === "." ? "," : "."
    normalized = cleaned.split(thousandsSep).join("").replace(decimalSep, ".")
  }

  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

/**
 * Does this token carry a money amount? Revolut prints the account currency as a
 * symbol prefix (€/$/£, e.g. "€5.67") OR a 3-letter code suffix (e.g. "5.67 RON",
 * "140,514.30 RON" for RON accounts). Both contain a digit.
 */
function isCurrencyToken(text: string): boolean {
  if (!/[0-9]/.test(text)) return false
  // Symbol anywhere (EN prefix "€5.67" OR RO suffix "111,24€") or a 3-letter
  // currency code at the end ("140,514.30 RON").
  return /[€$£]/.test(text) || /[A-Z]{3}$/.test(text)
}

/** Extract all tokens (text + position + size) from every page, in reading order. */
async function extractTokens(pdfBytes: Uint8Array): Promise<PageTokens[]> {
  const pdfjs = await loadPdfjs()
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(pdfBytes), // pdfjs detaches the buffer it's given; copy so the caller's bytes survive
    useSystemFonts: false,
    // On serverless there's no filesystem path for pdfjs's standard font/cmap
    // data, and we only read text positions (no rendering), so disable anything
    // that would try to fetch external resources.
    disableFontFace: true,
    isEvalSupported: false,
    // Run on the main thread — the separate worker file (pdf.worker.mjs) isn't
    // bundled into the serverless function on Vercel, so requesting it fails.
    disableWorker: true,
  }).promise

  const pages: PageTokens[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const viewport = page.getViewport({ scale: 1 })
    const viewportHeight = viewport.height
    // Scale X into the reference frame so the fixed column anchors match every
    // page template. Revolut's narrow (560pt) statement puts money-out at x≈316
    // instead of 335 — outside X_TOL — while the usual ~595pt pages scale by
    // ~1.0 (a shift under 0.3pt, far inside X_TOL), so they are unaffected.
    const xScale = REF_PAGE_WIDTH / viewport.width
    const content = await page.getTextContent()
    const tokens: Token[] = []

    for (const item of content.items as Array<{
      str: string
      transform: number[]
      width: number
      height: number
    }>) {
      const text = item.str
      if (!text || !text.trim()) continue
      const x0 = item.transform[4] * xScale
      const yBottom = item.transform[5]
      // pdfjs Y is from the bottom; convert to top-down so "smaller = higher".
      const yTop = viewportHeight - yBottom
      tokens.push({
        text: text.trim(),
        x0,
        x1: x0 + item.width * xScale,
        y: yTop,
        size: item.height || 0,
      })
    }
    pages.push({ page: p, tokens })
  }
  return pages
}

/** Group a page's tokens into lines by Y, then classify main vs sub-row. */
function groupLines(tokens: Token[]): Line[] {
  const sorted = [...tokens].sort((a, b) => a.y - b.y || a.x0 - b.x0)
  const lines: Line[] = []
  let current: Token[] = []
  let currentY: number | null = null

  for (const t of sorted) {
    if (currentY === null || Math.abs(t.y - currentY) <= Y_TOL) {
      current.push(t)
      if (currentY === null) currentY = t.y
    } else {
      lines.push(makeLine(current, currentY))
      current = [t]
      currentY = t.y
    }
  }
  if (current.length) lines.push(makeLine(current, currentY!))
  return lines
}

function makeLine(tokens: Token[], y: number): Line {
  const sorted = [...tokens].sort((a, b) => a.x0 - b.x0)
  // Representative size = max token size on the line (titles/main stand out).
  const size = Math.max(...sorted.map((t) => t.size))
  return { y, size, tokens: sorted, isMain: size >= MAIN_ROW_MIN_SIZE }
}

/** A main row is a real transaction only if it has a Balance token (x1 ≈ 556). */
function hasBalance(line: Line): boolean {
  return line.tokens.some((t) => Math.abs(t.x1 - X1_BALANCE) <= X_TOL && isCurrencyToken(t.text))
}

/**
 * Section-summary rows ("Cont (Contul Curent)" / "Depunere" / "Total" that
 * Revolut prints in the per-statement balance recap) carry a currency token in
 * the "Sold inițial" column (x0 ≈ 253) that real transaction rows never have.
 * They sit AFTER the table header (so `started` is already true) and otherwise
 * look like transactions — detect them so their huge totals aren't counted.
 */
function isSummaryRow(line: Line): boolean {
  return line.tokens.some((t) => Math.abs(t.x0 - X_SUMMARY) <= 15 && isCurrencyToken(t.text))
}

/** Pick the amount token whose anchor matches a column; return its parsed value. */
function amountAt(line: Line, anchor: number, edge: "x0" | "x1"): number | null {
  for (const t of line.tokens) {
    if (!isCurrencyToken(t.text)) continue
    const pos = edge === "x0" ? t.x0 : t.x1
    if (Math.abs(pos - anchor) <= X_TOL) {
      return parseAmount(t.text)
    }
  }
  return null
}

/**
 * Is the WHOLE token a money amount ("€5.67", "1.234,56€", "140,514.30 RON")?
 * `isCurrencyToken` only asks "digit + currency marker anywhere", which a merchant
 * name can satisfy too: "Mostly Just €2", "55 BARBER SHOP" (digit + 3 capitals at
 * the end), "To MONEY BOOKS 4 YOU". Filtering descriptions with it dropped such
 * names entirely, leaving an empty description.
 */
function isPureAmount(text: string): boolean {
  return (
    isCurrencyToken(text) &&
    /^[-−]?\s*[€$£]?\s*[-−]?\d[\d.,\s]*\s*(?:[€$£]|[A-Z]{3})?$/.test(text)
  )
}

/** Description = non-amount tokens at/after the description column, joined. */
function buildDescription(line: Line): string {
  const parts = line.tokens
    .filter((t) => t.x0 >= X_DESC_MIN && !isPureAmount(t.text))
    .map((t) => t.text)
  return parts.join(" ").replace(/\s+/g, " ").trim()
}

// A money amount at the END of a token's text: a 2-decimal number (optional
// space/comma/dot thousands grouping) with a currency symbol or 3-letter code,
// as a suffix ("607,00€" / "500,00 RON") or a prefix ("€607.00").
const TRAILING_AMOUNT_RE =
  /(\d[\d.,\s]*[.,]\d{2}\s*(?:[€$£]|[A-Z]{3})|[€$£]\s*\d[\d.,\s]*[.,]\d{2})$/

/**
 * Split a token that GLUES a description and its trailing money amount into one
 * text item. pdfjs sometimes emits an outgoing transfer row ("Перевод SWIFT,
 * получатель: … 607,00€") as a single token whose x0 sits in the description zone
 * but whose x1 reaches into a money column. The amount would then be missed (its
 * x0 doesn't match a column anchor) and the row would show 0/0. We detect that
 * case and return a description token + a synthetic amount token positioned EXACTLY
 * at the matching column anchor, so the normal column matching picks it up.
 *
 * The amount is LEFT-aligned in its column; the debit (x0≈335) and credit (x0≈417)
 * columns are far enough apart that the token's right edge (x1) cleanly tells them
 * apart (a debit amount ends well before X_CREDIT; a credit amount ends after it).
 */
function splitGluedAmount(t: Token): { desc: Token; amount: Token } | null {
  if (!isCurrencyToken(t.text)) return null
  if (!/[A-Za-zЀ-ӿ]/.test(t.text)) return null // no letters → already a pure amount token
  if (t.x0 >= X_DEBIT - X_TOL) return null // doesn't start in the description zone
  if (t.x1 >= X1_BALANCE - 40) return null // amount sits in the balance column → leave it

  const m = t.text.match(TRAILING_AMOUNT_RE)
  if (!m) return null
  const amountText = m[0].trim()
  if (parseAmount(amountText) === null) return null

  // The text before the amount must be real description. If it's empty, this is a
  // PURE amount token whose currency is a 3-letter code (e.g. "168.99 RON") — the
  // "letters" are just the code, NOT a glued description. Leave it where it is, so
  // amounts in non-symbol-currency columns (incl. the summary "Sold inițial"
  // column) keep their position and are matched/skipped normally.
  const descText = t.text.slice(0, t.text.length - m[0].length).trim()
  if (!descText) return null

  const anchor = t.x1 < X_CREDIT ? X_DEBIT : X_CREDIT
  return {
    desc: { text: descText, x0: t.x0, x1: Math.max(t.x0, anchor - 2), y: t.y, size: t.size },
    amount: { text: amountText, x0: anchor, x1: t.x1, y: t.y, size: t.size },
  }
}

/** Expand any glued description+amount tokens in a line (others pass through). */
function expandGluedTokens(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (const t of tokens) {
    const split = splitGluedAmount(t)
    if (split) {
      out.push(split.desc, split.amount)
    } else {
      out.push(t)
    }
  }
  return out
}

// --- Detail lines: the text printed UNDER a transaction ------------------------

/** The transaction that detail lines currently attach to (see `parseLines`). */
interface DetailTarget {
  tx: Transaction
  main: string // the main-row description (+ its wrapped second line, if any)
  parts: string[] // one entry per detail line, in printed order
  lastY: number // Y of the last line that belonged to this transaction
  lastDetailX1: number | null // right edge of the last detail line's text (wrap test)
}

// A detail text that ENDS with an amount ("Comision: 0,21€", "Fee: €0.01",
// "Non-Revolut fee: 65.00 MAD"): the fee line. The amount Revolut prints beside it,
// in the money column, is the transaction minus that fee — derivable, so not kept.
const ENDS_WITH_AMOUNT_RE = /(\d\s*(?:[€$£]|[A-Z]{3})|[€$£]\s*[\d.,\s]*\d)$/

/**
 * Does this detail text open a field of its own (so it cannot be the wrapped tail
 * of the line above)? A labelled field ("To: …", "Referință: …", "Получатель: …",
 * "Transaction Id: …"), an FX-rate line, a bare IBAN, or a crypto line.
 */
function startsNewDetailField(text: string): boolean {
  return (
    /^\p{L}[\p{L} .'-]{0,35}:(\s|$)/u.test(text) ||
    /=.*\bECB\b/i.test(text) ||
    /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(text) ||
    /^(Purchase|Sell) of /i.test(text)
  )
}

function composeDescription(target: DetailTarget): void {
  target.tx.description = [target.main, ...target.parts].filter(Boolean).join(DETAIL_SEPARATOR)
}

/**
 * Attach a sub-row's TEXT to the transaction above it. Returns false when the line
 * is not one of that transaction's details (caller then stops attaching).
 *
 * - The text is every token in the Description column — INCLUDING amounts written
 *   inside it ("Comision: 0,21€", "Cursul Revolut 1,00€ = 18,94 MDL (…)"), so
 *   unlike `buildDescription` currency tokens are not filtered out here.
 * - A figure the sub-row prints in a money column is the original-currency amount
 *   (beside the FX rate, or alone under a foreign transfer: "410,00 UAH") or a
 *   crypto quantity — kept as text, except beside a fee (see ENDS_WITH_AMOUNT_RE).
 *   It is NEVER counted as money: amounts come only from the main row.
 * - A long reference wraps onto the next sub-row: when the previous detail ended at
 *   the column's right edge, this line continues it (joined with a space, not a
 *   separator).
 */
function attachDetailLine(target: DetailTarget, line: Line): boolean {
  if (line.size > DETAIL_MAX_SIZE) return false
  if (line.y - target.lastY > DETAIL_MAX_GAP) return false

  const descTokens = line.tokens.filter((t) => t.x0 >= X_DESC_MIN && t.x0 < X_DEBIT - X_TOL)
  const moneyTokens = line.tokens.filter(
    (t) => Math.abs(t.x0 - X_DEBIT) <= X_TOL || Math.abs(t.x0 - X_CREDIT) <= X_TOL,
  )
  const text = descTokens
    .map((t) => t.text)
    .join(" ")
    .replace(/�/g, "") // glyphs with no Unicode mapping
    .replace(/\s+/g, " ")
    .trim()
  const money = ENDS_WITH_AMOUNT_RE.test(text) ? [] : moneyTokens.map((t) => t.text)
  const lineText = [text, ...money].filter(Boolean).join(DETAIL_SEPARATOR)
  if (!lineText) return true // nothing readable in our columns — not a reason to stop

  const continuesPrevious =
    text !== "" &&
    target.parts.length > 0 &&
    target.lastDetailX1 !== null &&
    target.lastDetailX1 >= DETAIL_WRAP_X1 &&
    !startsNewDetailField(text)
  if (continuesPrevious) target.parts[target.parts.length - 1] += " " + lineText
  else target.parts.push(lineText)

  target.lastDetailX1 = text ? Math.max(...descTokens.map((t) => t.x1)) : null
  target.lastY = line.y
  composeDescription(target)
  return true
}

/**
 * Join the SECOND line of a long main description ("Transfer to The Excellent
 * Academics Ltd The Excellent" + "Academics Ltd") back onto it. Only a main-size
 * line right under the row, before any sub-row, wholly inside the Description
 * column and carrying no amount qualifies.
 */
function attachWrappedDescription(target: DetailTarget, line: Line): boolean {
  if (target.parts.length > 0) return false
  if (line.y - target.lastY > WRAP_MAX_GAP) return false
  const inDescColumn = line.tokens.every(
    (t) => t.x0 >= X_DESC_MIN && t.x1 < X_DEBIT - X_TOL && !isCurrencyToken(t.text),
  )
  if (!inDescColumn) return false
  const text = line.tokens
    .map((t) => t.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  if (!text) return false

  target.main = target.main ? `${target.main} ${text}` : text
  target.lastY = line.y
  composeDescription(target)
  return true
}

/**
 * Is this line the transaction-table header?
 * Revolut statements come in Romanian ("Dată Descriere Sume retrase Sume
 * adăugate Sold"), English ("Date Description Money out Money in Balance"), and
 * Russian ("Дата Описание Списания Пополнения Остаток средств"). We require the
 * description word + the money-out word; that already excludes the balance-summary
 * header (which uses Product/Produs/Продукт, not a description word).
 */
function isTableHeader(line: Line): boolean {
  const text = line.tokens
    .map((t) => t.text)
    .join(" ")
    .toLowerCase()
  const hasDescription =
    text.includes("descriere") || text.includes("description") || text.includes("описание")
  const hasMoneyOut =
    text.includes("sume retrase") || text.includes("money out") || text.includes("списания")
  // The balance word ("Sold"/"Balance"/"Остаток средств") can wrap onto a separate
  // line (RU), so we don't require it. Description + Money-out already exclude the
  // balance-summary header, which uses Product/Produs/Продукт (no description word).
  return hasDescription && hasMoneyOut
}

/**
 * Is this line the start of a CURRENT-ACCOUNT section ("Account transactions from
 * <date> to <date>", size ~11.7)? It both opens the statement and RESUMES extraction
 * after a skipped sub-statement.
 *
 * Each locale's sub-ACCOUNT title shares a prefix with this one and only the
 * continuation tells them apart — RO "cont de la <date>" vs "contul pentru <Name>",
 * RU "по счету с <date>" vs "по счету пользователя <Name>", EN "Account transactions"
 * vs "Account for <Name>" — so match the continuation, and check this BEFORE
 * `isSeparateAccountSection`.
 */
function isCurrentAccountSection(line: Line): boolean {
  if (line.size < 10) return false // section titles are large (~11.7)
  const text = line.tokens
    .map((t) => t.text)
    .join(" ")
    .toLowerCase()
  return /account transactions from|din cont de la|операции по счету с/.test(text)
}

/**
 * Is this line the start of a SEPARATE-ACCOUNT sub-statement — a section we must
 * SKIP? These are NOT the current account: they have their own balance series,
 * which would corrupt the running balance if included. They do not necessarily come
 * after all current-account transactions (see `isCurrentAccountSection`), so we skip
 * them and resume at the next current-account title. Observed titles (size ~12.4pt):
 *   - savings/deposits: "Deposit transactions from ..." (EN), "Depuneri de la ..." (RO),
 *     "Операции пополнения ..." (RU savings). The RU word "пополнени" also appears in the
 *     everyday "Пополнение счета" top-up TRANSACTIONS (size ~8.2), so we only match it as
 *     part of the section phrase and rely on the caller's size gate.
 *   - pockets/vaults:   "Tranzacții din Buzunare personale și de grup ..." (RO pockets),
 *     "Tranzacții din Seifuri personale și de grup ..." (RO vaults), "Операции по Личным
 *     и Групповым сейфам ..." (RU vaults) / "... кошелькам ..." (RU pockets). ("сейф"
 *     with a Latin "c" is a font quirk.)
 *   - sub-accounts:     "Tranzacții din contul pentru <Name> ..." (RO accounts opened for
 *     family members) / "account for <Name>" (EN) / "Операции по счету пользователя
 *     <Name> ..." (RU). A SEPARATE balance series.
 * Each pocket/vault/sub-account transfer's current-account side is already in the main
 * section, so these sections are purely supplementary.
 *
 * NOTE: the reverted/refunded tail ("Reverted ..." / "Înapoiate din ...") is NOT a
 * hard stop. It is only the informational tail of the CURRENT period, and a full-
 * year statement can concatenate SEVERAL periods (each "Account transactions ..." +
 * table + Reverted tail), chained by balance — we must keep extracting past it.
 * Reverted rows are excluded automatically: their table has no Balance column
 * ("Start date | Description | Money out | Money in"), so `hasBalance` skips them.
 */
function isSeparateAccountSection(line: Line): boolean {
  if (line.size < 10) return false // section titles are large (~12.4)
  const text = line.tokens
    .map((t) => t.text)
    .join(" ")
    .toLowerCase()
  return /deposit transactions|depuneri|buzunare|seif|pocket|vault|account for|contul pentru|[сc]ейф|депозит|кошельк|пользовател|операции пополнени/.test(text)
}

/**
 * Parse a Revolut statement PDF into structured data, deterministically.
 *
 * Strategy (proven on real statements):
 *   - Extraction starts only AFTER the transaction-table header row, so the
 *     balance-summary block at the top is never mistaken for transactions.
 *   - A single PDF may concatenate several periods (each balance-summary + table +
 *     "Reverted" tail), chained by balance. Reverted rows have no Balance column so
 *     they are skipped, and the next period's table header re-syncs extraction.
 *   - Savings/pockets/vault/sub-account sections are SKIPPED, not stopped at: they
 *     can sit BETWEEN two current-account periods, so extraction resumes at the next
 *     "Account transactions from …" title.
 *   - Each transaction's amounts come only from its MAIN row (size ≥ 7); its
 *     sub-rows (counterparty, reference, card, fee, FX rate, …) add TEXT to the
 *     description, never amounts.
 *   - Amounts are matched to columns by X anchor; only €/$ tokens count, so
 *     foreign-currency figures (e.g. "72.00 MDL") are ignored automatically.
 */
export async function parseRevolut(pdfBytes: Uint8Array): Promise<StatementData> {
  const pages = await extractTokens(pdfBytes)
  return parseLines(pages)
}

/**
 * Turn a sequence of page token-lists into one reconciled statement (one balance
 * series). This is the core extraction; `parseRevolut` runs it over the whole PDF,
 * and `parseRevolutAccounts` runs it per currency-section of a multi-currency PDF.
 */
function parseLines(pages: PageTokens[]): StatementData {
  const transactions: Transaction[] = []

  let openingBalance: number | null = null
  let closingBalance: number | null = null
  let currentDate = ""
  let started = false // have we passed the transaction-table header yet?
  let inSeparateAccount = false // inside a separate-account sub-statement — skip it
  // The transaction the next detail lines belong to. Any line that is not one of
  // its details (a header, a section title, the footer, another row) clears it, so
  // text can only ever attach to the transaction printed directly above it.
  let target: DetailTarget | null = null

  for (const { page, tokens: pageTokens } of pages) {
    const lines = groupLines(pageTokens)
    target = null // a transaction's details never continue onto the next page

    for (const line of lines) {
      // A current-account section title ends any separate-account section we were
      // skipping. Revolut does NOT always put the sub-statements last: a statement
      // covering a long period is emitted as several blocks, and each block carries
      // its OWN pockets/vaults section — "Account … 1 Jan → 16 Mar", "Pockets …",
      // "Account … 16 Mar → 31 Dec", "Pockets …". Treating the first sub-statement
      // as a permanent stop silently dropped every later period (one real statement
      // lost 69 of its 94 pages while still reconciling, because the truncated
      // series is self-consistent). So we SKIP these sections instead of stopping.
      if (isCurrentAccountSection(line)) {
        inSeparateAccount = false
        target = null
        continue
      }
      // Enter a separate-account sub-statement (savings/deposits/pockets/vaults/
      // sub-accounts): its own balance series would corrupt ours, so skip until the
      // next current-account section. The reverted/refunded tail is NOT one of these
      // — its rows have no Balance column and are skipped by `hasBalance` below.
      if (isSeparateAccountSection(line)) {
        inSeparateAccount = true
        target = null
        continue
      }
      if (inSeparateAccount) continue
      // Begin extracting only after the transaction-table header. (The header
      // repeats on every page, so this also re-syncs after page breaks.)
      if (isTableHeader(line)) {
        started = true
        target = null
        continue
      }
      if (!started) continue
      // Sub-rows belong to the main row above: they add TEXT to its description
      // (counterparty, reference, FX rate, …) — their amounts are never counted.
      if (!line.isMain) {
        if (target && !attachDetailLine(target, line)) target = null
        continue
      }

      // Split any token that glues a description and its trailing amount (e.g. an
      // outgoing "Перевод SWIFT … 607,00€") so the amount lands in its column.
      const work: Line = { ...line, tokens: expandGluedTokens(line.tokens) }

      // Real transaction rows always carry a balance (x1 ≈ 556). Lines without
      // one are stray/non-transaction main lines — skip, don't stop. The one
      // exception joins the row above: the second line of a long description.
      if (!hasBalance(work)) {
        if (!(target && attachWrappedDescription(target, line))) target = null
        continue
      }
      if (isSummaryRow(work)) {
        // per-section "Cont"/"Depunere"/"Total" summary, not a transaction
        target = null
        continue
      }

      const debit = amountAt(work, X_DEBIT, "x0") ?? 0
      const credit = amountAt(work, X_CREDIT, "x0") ?? 0
      const balance = amountAt(work, X1_BALANCE, "x1")

      const dateText = normalizeDate(work)
      if (dateText) currentDate = dateText

      const description = buildDescription(work)

      const tx: Transaction = {
        date: currentDate,
        description,
        debit,
        credit,
        balance,
        page,
      }
      transactions.push(tx)
      target = { tx, main: description, parts: [], lastY: line.y, lastDetailX1: null }

      if (openingBalance === null && balance !== null) {
        openingBalance = balance - credit + debit
      }
      if (balance !== null) closingBalance = balance
    }
  }

  return {
    bank: "Revolut",
    openingBalance: openingBalance ?? 0,
    closingBalance: closingBalance ?? 0,
    transactions,
  }
}

// --- Multi-currency bundles --------------------------------------------------
// One PDF can bundle several CURRENT accounts in DIFFERENT currencies (e.g. a
// EUR account then a GBP account), each with its own "Extras <CUR>"/"<CUR>
// Statement" page header, Balance summary and balance series. Those series do NOT
// chain (different currencies), so they must be reconciled SEPARATELY. We detect
// the per-page currency from the big page header and split the pages by currency.

const KNOWN_CURRENCIES = new Set([
  "EUR", "USD", "GBP", "RON", "MDL", "NOK", "DKK", "SEK", "PLN", "CHF",
  "HUF", "CZK", "BGN", "TRY", "CAD", "AUD", "JPY", "UAH", "BRL", "ZAR",
])

/**
 * The currency of a page, read from its largest-font header line ("Extras EUR" /
 * "EUR Statement" / "Выписка EUR"). Returns a 3-letter code from the allow-list,
 * or null if none is found (caller inherits the previous page's currency).
 */
function detectPageCurrency(tokens: Token[]): string | null {
  if (!tokens.length) return null
  const maxSize = Math.max(...tokens.map((t) => t.size))
  if (maxSize < 14) return null // page headers are large (~20.6); body text is ~8
  for (const t of tokens) {
    if (t.size < maxSize - 1) continue
    const m = t.text.toUpperCase().match(/[A-Z]{3}/g)
    if (m) for (const code of m) if (KNOWN_CURRENCIES.has(code)) return code
  }
  return null
}

/**
 * Parse a Revolut PDF into ONE account per currency. For the common single-
 * currency statement this returns a single account whose `data` is exactly what
 * `parseRevolut` produces (so that path is unchanged). For a multi-currency bundle
 * it returns one account per currency, each parsed (and later reconciled) on its
 * own page range.
 */
export async function parseRevolutAccounts(
  pdfBytes: Uint8Array,
): Promise<{ currency: string; data: StatementData }[]> {
  const pages = await extractTokens(pdfBytes)

  // Currency per page, carrying the last known currency forward across any page
  // that has no detectable header.
  const perPage: string[] = []
  let last = ""
  for (const page of pages) {
    const c = detectPageCurrency(page.tokens) ?? last
    perPage.push(c)
    if (c) last = c
  }

  const distinct = new Set(perPage.filter(Boolean))
  // Single currency (or undetectable) → behave exactly like parseRevolut.
  if (distinct.size <= 1) {
    return [{ currency: [...distinct][0] ?? "", data: parseLines(pages) }]
  }

  // Group CONTIGUOUS pages by currency, then parse each group on its own. Each page
  // keeps its absolute PDF page number, so the Source column stays correct.
  const groups: { currency: string; pages: PageTokens[] }[] = []
  for (let i = 0; i < pages.length; i++) {
    const cur = perPage[i]
    const g = groups[groups.length - 1]
    if (g && g.currency === cur) g.pages.push(pages[i])
    else groups.push({ currency: cur, pages: [pages[i]] })
  }
  return groups.map((g) => ({ currency: g.currency, data: parseLines(g.pages) }))
}

/**
 * Join the leftmost (date-column) tokens and convert to ISO. The Description
 * column starts at x0 ≈ 125 (both RO and EN), so we keep only tokens left of 120
 * — otherwise the description (e.g. "Transfer from...") gets glued onto the date.
 */
function normalizeDate(line: Line): string {
  const dateTokens = line.tokens
    .filter((t) => t.x0 < 120 && !isCurrencyToken(t.text))
    .map((t) => t.text)
  const raw = dateTokens.join(" ").trim()
  return toIsoDate(raw) || raw
}

const MONTHS: Record<string, string> = {
  // Romanian (as printed on RO statements, e.g. "2 ian. 2025")
  ian: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  mai: "05",
  iun: "06",
  iul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  noi: "11",
  dec: "12",
  // English (e.g. "2 Jan 2025"); overlaps reuse the same 3-letter keys.
  jan: "01",
  may: "05",
  jun: "06",
  jul: "07",
  nov: "11",
  // (apr/aug/sep/oct/dec/feb/mar share spelling across both languages)
  // Russian (e.g. "15 янв. 2024 г."); keyed by the first 3 letters, lowercased.
  янв: "01",
  фев: "02",
  мар: "03",
  апр: "04",
  май: "05",
  мая: "05",
  июн: "06",
  июл: "07",
  авг: "08",
  сен: "09",
  окт: "10",
  ноя: "11",
  дек: "12",
}

/**
 * Convert a date to ISO, handling both orders Revolut prints:
 *   - day-first  (RO + EN): "10 apr. 2024" / "11 Jun 2024"
 *   - month-first (EN):     "Jun 11, 2024"
 * Returns "" if it matches neither. Day-first is tried first, so RO is untouched.
 */
function toIsoDate(raw: string): string {
  let m = raw.match(/(\d{1,2})\s+([a-zA-ZăâîЀ-ӿ]+)\.?\s+(\d{4})/)
  if (m) {
    const month = MONTHS[m[2].slice(0, 3).toLowerCase()]
    if (month) return `${m[3]}-${month}-${m[1].padStart(2, "0")}`
  }
  m = raw.match(/([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/)
  if (m) {
    const month = MONTHS[m[1].slice(0, 3).toLowerCase()]
    if (month) return `${m[3]}-${month}-${m[2].padStart(2, "0")}`
  }
  return ""
}
