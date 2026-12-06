/**
 * The app's changelog — hand-curated, newest first.
 *
 * This is DATA, not UI copy (labels for the page live in `strings.ts`). Only notable,
 * user-visible changes go here — one entry per day, one plain sentence per item.
 * Rendered by `app/changelog/page.tsx`; the link to it shows only in Developer view.
 *
 * Convention: when you ship a notable change, add an item to the entry for that day
 * (create the day if missing) in the same commit.
 */

export type ChangelogEntry = {
  date: string // ISO yyyy-mm-dd
  title: string
  items: string[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-12-06",
    title: "Full Revolut descriptions, Days difference in the expense report",
    items: [
      "Screwfix receipts partly paid from the shop's store credit (the bank charged less than the receipt, e.g. 13.85 for a 16.95 receipt) are now found when the bank posts 0–3 days after the receipt, flagged TBC with the reason \"store credit\" and both amounts.",
      "The expense report has a Days difference column again — on screen, in the CSV and in Excel — placed just before the matched account: how many days after the expense date the bank posted the charge (+2), or before it (-3).",
      "Revolut transactions now show everything the statement prints under them — the name of the Revolut user a transfer went to or came from, the merchant's full name and city, IBAN, card, fee, and the exchange rate with the original-currency amount — joined with \" · \", so you no longer need to open the PDF to find them.",
      "Long Revolut descriptions that wrap onto a second line in the PDF are no longer cut off, and a few merchant names that were dropped entirely (e.g. \"55 BARBER SHOP\") now appear.",
      "The Copy to clipboard button keeps the same width when it shows \"Copied ✓\", so the buttons next to it no longer shift after a click.",
    ],
  },
  {
    date: "2026-12-01",
    title: "Clean paste into Excel",
    items: [
      "Copy to clipboard now pastes into Excel with a plain Ctrl+V and keeps a clean layout (one line per row, normal font, amounts as 10000.00) — no need for Ctrl+Shift+V anymore.",
      "Expenses charged with a rounded amount (e.g. receipt 39.98, bank 40.00 — up to 5 cents off) are now found, flagged TBC with the reason \"rounding\".",
      "Expenses whose amount was lowered below the receipt (e.g. diesel receipt 100.00, 20.00 of personal items removed → expense 80.00) are now found when the supplier and date match, flagged TBC with the reason \"partial receipt\" — an expense LARGER than the bank charge is still not matched.",
      "Partial-receipt matches are now much stricter (the bank line must carry the supplier's brand, not just a town name; no ATM withdrawals; the bank must post 0–3 days after the receipt; at most a quarter of the charge left unclaimed) — on a real client this cut wrong partial matches from 18 to 4 while keeping every genuine one.",
      "The expense report has a new Matched amount column (after the bank description — on screen, in the CSV and in Excel) showing the bank debit each expense matched, so a rounding or partial-receipt difference is visible at a glance.",
      "In the exported expense report, the TBC column now shows only TRUE (match to confirm) or blank — FALSE is gone.",
      "Download CSV / Download Excel are regular downloads again, so the file shows in the browser's Downloads list and opens from there; Save as… (pick the folder) moved to the ▾ next to each button.",
    ],
  },
  {
    date: "2026-11-30",
    title: "Paste expenses with PDF statements, simpler expense report",
    items: [
      "Expense rows can now be pasted from Excel (Ctrl+V) in PDF statements mode too, once the PDFs are attached — no need to save them as a file first.",
      "The expense report no longer has a Days column — on screen, in the CSV or in Excel; a date gap worth checking already shows as TBC, with the gap in its reason.",
    ],
  },
  {
    date: "2026-11-28",
    title: "Copy to clipboard",
    items: [
      "Every table has a Copy to clipboard button (shown first, before the downloads) that copies it tab-separated, with the header row, ready to paste into an Excel sheet.",
      "The copy carries the same rows as the downloads: the Financial period you picked (e.g. only 2023), whatever column filters or sort are on screen.",
      "Amounts as 10000.00 (no thousands separator): in the Excel export, and when a copy is pasted into Excel — Debit, Credit and Balance land as numbers with two decimals (10000.00, 45.20), not 10000 / 45.2.",
      "Re-import: a Ctrl+V now shows a notification at the bottom of the screen — \"Pasting…\", then \"✓ Pasted 245 transaction rows\" (or expense rows), noting when it replaced earlier rows.",
      "Expense report: feeding back a report the app made earlier (pasted or loaded) updates its Found, TBC, Matched… columns in place instead of adding a second set (\"Found2\").",
    ],
  },
  {
    date: "2026-11-27",
    title: "Expenses from Excel, wider expense matching, dark theme",
    items: [
      "Dark theme: the app follows the device's light / dark setting, and a switch in the header (Match device / Light / Dark) overrides it — remembered in the browser.",
      "The expenses file can now be an Excel workbook (.xlsx) as well as a CSV.",
      "Re-import: expense rows can be pasted from Excel too (Ctrl+V) — a paste with an expenses header goes to the expenses, not the transactions.",
      "Re-import: the expenses box appears once the transactions are in (transactions first), and a second Ctrl+V briefly notes that it replaced the previous transactions or expenses.",
      "Expense matching accepts a bank posting up to 7 days from the receipt date (was 5).",
      "Supplier names written with different spacing now match — \"B&Q Ireland\" ↔ \"B & Q\", \"PTRS Limited\" ↔ \"P T R S\".",
      "Built-in supplier aliases link suppliers the bank shows under another name (e.g. CSS LTD ↔ CITYSAWSERVICE, Applus ↔ NCTS).",
      "Expense report: a TBC column flags matches worth a second look (bank posted before the receipt, more than 3 days after it, or several possible debits), with the reason — on screen and in the CSV / Excel export.",
      "In the transactions table, debits whose expense match is TBC get the category \"Expenses TBC\" (instead of \"Expenses\"), so the Category filter shows just the ones to confirm.",
      "Late-paying suppliers: a built-in list lets a supplier be charged later than 7 days after its invoice (eFlow: up to 25 days). Such matches are always flagged TBC.",
      "Transactions table: the Debit, Credit and Category filters have a \"Remove blanks\" option that hides rows with that cell empty.",
    ],
  },
  {
    date: "2026-11-26",
    title: "Drag and drop",
    items: [
      "Drag bank statements (and CSV / Excel / expenses files) straight onto an upload box instead of using the file dialog.",
    ],
  },
  {
    date: "2026-09-13",
    title: "Paste from Excel, Features and Changelog pages",
    items: [
      "Re-import: select the rows in Excel, copy, and press Ctrl+V anywhere on the page — no file needed.",
      "Features page (header link) listing what the app can do, grouped by task; and this Changelog page, linked in Developer view.",
    ],
  },
  {
    date: "2026-09-12",
    title: "Excel export, Save As dialog, Clear / Cancel",
    items: [
      "Excel export: one .xlsx workbook per result (Summary, Combined, one sheet per account, Expenses) with real dates and amounts.",
      "CSV and Excel exports open a native Save As dialog so you pick the folder; it reopens in the last folder used.",
      "Re-import accepts .xlsx workbooks and keeps hand-typed categories and each row's original Source.",
      "Clear and Cancel sit in one slot beside Reconcile; Cancel also stops the in-flight AI calls on the server.",
      "Consolidated (Revolut Custom) result: the summary's account names jump to each account table and back.",
      "File inputs show an \"Uploaded N files\" status that stays in sync when a file is removed.",
    ],
  },
  {
    date: "2026-09-10",
    title: "PTSB descriptions, expense report details",
    items: [
      "PTSB hybrid parser: numbers stay deterministic (digit cipher solved from balance arithmetic), descriptions are read from the rendered pages by AI — one page per call, with a stronger-model retry for badly read pages.",
      "Revolut consolidated: the ro-md template's transaction-section title is recognised (was reported as \"nothing in scope\").",
      "Expense report shows the matched bank description and the signed day gap, so a match is reviewable without opening the PDF.",
    ],
  },
  {
    date: "2026-09-08",
    title: "Revolut narrow template",
    items: [
      "Revolut: the narrower 560pt page template is parsed (previously 0 transactions), and separate-account sections no longer truncate the rest of the statement.",
    ],
  },
  {
    date: "2026-07-17",
    title: "CSV re-import, # column, per-account periods",
    items: [
      "Re-import a transactions CSV this app exported earlier — rebuilt and re-reconciled entirely in the browser, no PDF re-parse, no AI.",
      "The Account column is always shown, and a \"#\" statement-order column lets you restore the original order after sorting elsewhere.",
      "Financial period slices and re-reconciles each account in multi-account mode.",
      "Expense matching requires the supplier name (exact amount + name + ±5 days) — removes coincidental same-amount matches.",
      "Performance baseline harness (npm run test:perf) guards the deterministic path's speed.",
    ],
  },
  {
    date: "2026-07-13",
    title: "Expense reconciliation",
    items: [
      "Upload an expenses.csv alongside the statements: each expense is matched to a statement debit, with a found / not-found report and CSV export.",
      "Gemini Pro option removed; the model list is Flash-Lite + Flash.",
    ],
  },
  {
    date: "2026-07-12",
    title: "Multiple bank accounts",
    items: [
      "\"+ Add another bank statement\": several accounts per client, each reconciled independently, with a combined table carrying an Account column.",
      "Multi-PDF statements are ordered chronologically (not by balance chain) and gap detection is corrected accordingly.",
    ],
  },
  {
    date: "2026-07-01",
    title: "Category editing, column filters, check mode",
    items: [
      "Inline category editing via a combobox; a change applies to every row with the same description.",
      "Excel-style per-column sort and filter on the transaction table.",
      "Check mode: tick each row as verified while checking it against the PDF.",
      "Beta badge and a clearer Financial-period control.",
    ],
  },
  {
    date: "2026-06-30",
    title: "Transaction categorization",
    items: [
      "Automatic categorization (keyword rules first, AI only for the rest), behind a toggle.",
      "Files panel lists every uploaded PDF with its data and duplicate / ignored badges.",
    ],
  },
  {
    date: "2026-06-29",
    title: "Source column, duplicates, discrepancy navigator",
    items: [
      "Source column: which file and page each transaction came from (also in the CSV).",
      "Duplicate statements in a multi-PDF upload are detected and excluded, with a warning.",
      "Each balance discrepancy links to its row, plus a floating navigator between discrepancies.",
      "BOI: encrypted PDFs and no-activity months are handled deterministically.",
      "Revolut: glued description+amount tokens and Russian separate-account sections; consolidated statements with joint accounts, and \"no current accounts\" is no longer a failure.",
    ],
  },
  {
    date: "2026-06-28",
    title: "Financial period, Developer view",
    items: [
      "Financial period filter: slice the result to a year or range and re-reconcile it.",
      "Developer-view toggle: a clean production result by default, full detail (equation, trace, corrections) when on.",
      "Multi-file gaps are named by the missing period; false and duplicate gaps fixed.",
      "Floating back-to-top button for long results.",
    ],
  },
  {
    date: "2026-06-27",
    title: "PTSB parser, Revolut multi-period / multi-currency",
    items: [
      "Deterministic PTSB parser: the anti-extraction font's digits are decoded from balance arithmetic.",
      "Revolut: multi-period statements, multi-currency bundles reconciled per currency, vaults and sub-accounts skipped.",
      "Regression harness keeps a CSV snapshot per statement and prints a row-level diff on any change.",
    ],
  },
  {
    date: "2026-06-26",
    title: "Revolut consolidated, regression harness, AI fallback",
    items: [
      "Revolut consolidated (\"Custom\") statements: each current account reconciled separately.",
      "Regression harness over real statements with an HTML report.",
      "When a deterministic parser finds 0 transactions, extraction falls back to AI vision.",
      "BOI glued \"OD\" overdraft balances; AIB \"OPENING BALANCE\" row on loan statements.",
    ],
  },
  {
    date: "2026-06-25",
    title: "Revolut locales and soft verdict",
    items: [
      "Revolut parser reads RO / EN / RU statements and non-euro currencies.",
      "A soft (amber) verdict for an out-of-balance fully explained by a known bank-side inconsistency (e.g. crypto spreads).",
    ],
  },
  {
    date: "2026-06-17",
    title: "Multi-PDF upload",
    items: [
      "Several PDFs of one account are chained by balance, with missing statements flagged.",
      "pdfjs hardened for the serverless runtime.",
    ],
  },
  {
    date: "2026-06-16",
    title: "Deterministic parsers",
    items: [
      "Deterministic parsers for Revolut, AIB and Bank of Ireland, reading the PDF's text positions — exact on the target banks.",
      "Per-bank prompt registry for the AI path.",
    ],
  },
  {
    date: "2026-06-14",
    title: "First version",
    items: [
      "PDF upload, Gemini extraction with page parallelization, integer-cent reconciliation (±2 cents), model cascade, row-by-row running-balance diagnosis, CSV export.",
    ],
  },
]
