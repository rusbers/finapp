/**
 * All user-facing strings live here, in one place.
 *
 * This is NOT i18n yet — it's just keeping copy organized so that adding
 * translations later is easy. When you do want multiple languages, this object
 * becomes the English ("en") entry and you add other locales alongside it.
 */

export const strings = {
  appName: "App", // TODO: set your app name here once chosen
  betaBadge: "Beta", // signals the app is still in beta
  pageTitle: "statement check",
  pageSubtitle: "Upload a statement, then verify the extraction and reconciliation one at a time.",

  fileLabel: "Bank statement (PDF)",
  checkButton: (n: number) => `Reconcile ${n === 1 ? "statement" : "statements"}`,
  checkingButton: "Reconciling…",
  clearButton: "Clear", // start over: drops the attached files, accounts and the result
  cancelButton: "Cancel", // stop the in-flight reconciliation (files stay attached)
  cancelledNote: "Reconciliation cancelled.",
  filesSelected: (n: number) => `${n} file${n === 1 ? "" : "s"} selected`,
  // File picker (app/file-picker.tsx): the button + status text next to it.
  chooseFiles: "Choose files",
  chooseFile: "Choose file",
  filesUploaded: (n: number) => `Uploaded ${n} file${n === 1 ? "" : "s"}`,
  noFileSelected: "No file selected",
  orDragHere: "or drag files here", // drop-zone hint at the right of the picker
  dropFilesHere: (multiple: boolean) => `Drop ${multiple ? "files" : "the file"} to attach`,
  removeFile: "Remove",

  // Input source: extract from PDFs, or re-import a previously-exported transactions
  // file (the app's CSV or Excel export).
  sourcePdf: "PDF statements",
  sourceCsv: "Reconciled CSV / Excel",
  csvFileLabel: "Transactions file (CSV or Excel from a previous export)",
  importCsvButton: "Reconcile file",
  importCsvInfo:
    "Re-load accounts you already reconciled from a CSV or Excel file this app exported — or paste the rows straight from Excel — no PDF re-parse — then match them against expenses. Categories you typed in the spreadsheet are kept. A multi-account workbook is read from its Combined sheet.",
  csvImportBadFormat:
    "Not a recognized transactions export. Expected the Date, Debit, Credit and Balance columns of a previous CSV or Excel export (a workbook needs its Combined or transactions sheet; when pasting, include the header row).",
  csvImportEmpty: "This file has no transaction rows.",
  // Paste from Excel: Ctrl+C on the rows in Excel, Ctrl+V anywhere on the page.
  pasteHint: "…or select the rows in Excel (header row included), copy, and press Ctrl+V anywhere on this page.",
  pastedStatus: (rows: number) => `Pasted from Excel — ${rows} row${rows === 1 ? "" : "s"}`,
  removePasted: "Remove pasted rows",

  // Processing feedback
  uploading: (pct: number) => `Uploading… ${pct}%`,
  processingSteps: { reading: "Reading pages", extracting: "Extracting", reconciling: "Reconciling" },

  // View mode (clean production view vs full developer detail)
  devView: (on: boolean) => `Developer view: ${on ? "On" : "Off"}`,
  // Appearance switch (header) — icon buttons; these are their tooltips / accessible names.
  theme: { label: "Theme", system: "Match device", light: "Light", dark: "Dark" },
  // Sub-pages (app/features, app/changelog): the shared back link + each page's labels.
  backToApp: "← Back to the app",
  // Features page — written for users; the header link is behind Developer view for now
  featuresLink: "Features",
  featuresTitle: "What you can do",
  featuresSubtitle: "Everything the app does today, grouped by task.",
  // Changelog page — the header link shows only in developer view
  changelogLink: "Changelog",
  changelogTitle: "Changelog",
  changelogSubtitle: "Notable changes to the app, newest first.",

  // Categorization toggle (uses AI for descriptions the rules don't catch)
  categorizeLabel: "Categorize transactions",
  // Categorization trace (developer view)
  categorizationHeading: "Categorization",
  categorizationTrace: (rules: number, ai: number, unique: number) =>
    `rules: ${rules} · AI: ${ai} row${ai === 1 ? "" : "s"} (${unique} unique description${unique === 1 ? "" : "s"})`,
  categorizationNoAi: (rules: number) => `rules: ${rules} · AI not used`,
  aiTag: "AI",
  editCategory: "Pick or type a category (applies to all rows with the same description)",
  addCategoryOption: (q: string) => `Add "${q}"`,

  // Test controls (developer view only)
  bankLabel: "Bank",
  primaryModelLabel: "Primary model",
  fallbackModelLabel: "Fallback model",
  enableFallbackLabel: "Use fallback if reconciliation fails",
  modelLiteName: "Flash-Lite (fastest)",
  modelFlashName: "Flash (balanced)",
  resetButton: "Reset to defaults",

  // Balance-based sign corrections
  correctionsHeading: (n: number) =>
    `${n} debit/credit ${n === 1 ? "sign was" : "signs were"} auto-corrected using the running balance:`,

  verdictPass: "Reconciled — balances match",
  verdictFail: "Out of balance — check the extraction",
  verdictSoft: "Out of balance — explained, not an extraction error",
  noTransactionsNote:
    "No transactions were found. This statement's format may not be recognized by the selected bank's parser (for example a different language or layout). Try the generic/AI option, or check the bank selection.",
  errorTooManyFiles: "Too many files. Please upload fewer statements at once.",
  // Multi-statement (combining several PDFs of the same account)
  perFileColumns: { file: "File", count: "Transactions", period: "Period", range: "Balance range" },
  perFileHeading: (n: number) => `Statements — ${n} file${n === 1 ? "" : "s"}`,

  // Expense reconciliation (match an expenses.csv against the statement debits)
  expensesLabel: "Expenses (CSV or Excel)",
  addExpensesButton: "+ Add expenses",
  removeExpenses: "Remove expenses",
  expensesPasteHint: "…or select the expense rows in Excel (header row included), copy, and press Ctrl+V anywhere on this page.",
  removePastedExpenses: "Remove pasted expenses",
  pasteReplacedTransactions: "Previous transactions replaced",
  pasteReplacedExpenses: "Previous expenses replaced",
  // Paste toast (bottom of the screen) — confirms a Ctrl+V was taken.
  pasteToastBusy: "Pasting…",
  pasteToastTransactions: (n: number) => `Pasted ${n} transaction row${n === 1 ? "" : "s"}`,
  pasteToastExpenses: (n: number) => `Pasted ${n} expense row${n === 1 ? "" : "s"}`,
  pasteToastNext: "Click Reconcile when ready",
  expensesPasteNeedsTransactions:
    "Those look like expenses — add the transactions first (file or paste), then paste the expenses.",
  expensesPasteNeedsStatements:
    "Those look like expenses — add the PDF statements first, then paste the expenses.",
  pdfPasteOnlyExpenses:
    "Only expense rows can be pasted here — to paste transactions, switch to Reconciled CSV / Excel.",
  expensesHeading: "Expense reconciliation",
  expensesSummary: (found: number, total: number, tbc: number) =>
    `${found} of ${total} expenses found in the statement${tbc > 0 ? ` · ${tbc} to confirm` : ""}`,
  expensesColumns: {
    supplier: "Supplier",
    description: "Description", // the EXPENSE's own description (export only — not shown on screen)
    category: "Category",
    date: "Date",
    amount: "Amount",
    found: "Found",
    tbc: "TBC", // a found match worth a second look (date gap / several possible debits)
    matched: "Matched",
    matchedDescription: "Bank description", // the statement line the expense matched, verbatim
    matchedAmount: "Matched amount", // the matched debit's amount (differs on rounding / partial matches)
    source: "Source",
    link: "Links", // optional column HEADER (short label in the UI; export keeps the CSV's own name)
  },
  expensesTbcHint: "To be confirmed — hover a row for the reason",
  expenseTbc: "Yes",
  expenseFound: "found",
  expenseNotFound: "not found",
  expenseLinkText: "Link", // the hyperlink text inside each cell (the URL itself stays hidden)
  // Files table — duplicate row badges
  fileBadgeDuplicate: "Duplicate",
  fileBadgeIgnored: "Ignored", // the copy that was excluded from the combined series
  fileDuplicateSubtitle: (other: string) => `Same statement as ${other} — remove it`,
  gapWarningTitle: "Possible missing statement",
  gapWarningBody:
    "These statements don't link up by balance — one or more statements may be missing from the series. The closing balance of one statement should match the opening balance of the next.",
  /** One precise line per gap: which period is missing, with the balance jump. */
  gapMissingPeriod: (beforeEnd: string, afterStart: string, balBefore: string, balAfter: string) =>
    `A statement covering ${beforeEnd} → ${afterStart} appears to be missing: balance jumps from ${balBefore} (closing on ${beforeEnd}) to ${balAfter} (opening on ${afterStart}).`,
  /** Production: just the missing period, no balance detail. */
  gapMissingPeriodShort: (beforeEnd: string, afterStart: string) =>
    `A statement covering ${beforeEnd} → ${afterStart} appears to be missing.`,
  gapMissingGeneric: "A statement appears to be missing from this series.",
  /** Fallback line when we can't date the gap (a statement had no dated rows). */
  gapMissingBalances: (balBefore: string, balAfter: string) =>
    `Balances don't link up: one statement closes at ${balBefore} but the next opens at ${balAfter} — a statement may be missing between them.`,
  chainedOk: "All statements link up by balance",

  // Duplicate statements (the same statement uploaded twice, often under a different name)
  duplicateWarningTitle: "Duplicate statement ignored",
  /** One line per duplicate: which file was ignored and which it matches. */
  duplicateOfLine: (fileName: string, duplicateOf: string) =>
    `${fileName} is the same statement as ${duplicateOf} — it was ignored.`,

  // Financial-period filter (slice the result to a year / custom range)
  periodLabel: "Financial period",
  // Clarifies what this control does vs the Date column filter (which is view-only).
  periodHint: "cut & reconcile a period to export it",
  periodAll: "All",
  periodCustom: "Custom…",
  periodCovers: (from: string, to: string) => `Covers ${from} → ${to}`,
  periodEmpty: "No transactions in this period",
  backToTop: "Back to top",
  /** Floating navigator that jumps to each row where the running balance doesn't add up. */
  nextDiscrepancy: (k: number, n: number) => `Next discrepancy (${k}/${n})`,

  // Per-column sort + filter dropdowns (BACKLOG 1.3) — presentation only.
  sortAsc: "Ascending",
  sortDesc: "Descending",
  sortAtoZ: "From A to Z",
  sortZtoA: "From Z to A",
  sortOldToNew: "From oldest to newest",
  sortNewToOld: "From newest to oldest",
  filterContains: "Contains…",
  filterSelectAll: "Select all",
  filterDeselectAll: "Deselect all",
  filterRemoveBlanks: "Remove blanks",
  filterMin: "Min",
  filterMax: "Max",
  clearColumn: "Clear",
  clearAllFilters: "Clear all filters",
  filterNoMatch: "No transactions match the current filters.",
  txCountFiltered: (shown: number, total: number) => `${shown} of ${total} transactions`,
  columnMenuAria: (col: string) => `Filter and sort ${col}`,
  // Manual verification (BACKLOG 2.1) — a per-row "verified" tick while checking vs the PDF.
  checkMode: "Check mode",
  verifiedColumn: "Verified",
  verifiedCount: (done: number, total: number) => `${done} of ${total} verified`,
  // Month labels for the Excel-style date filter tree (index 0 = January).
  monthNames: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],

  // Revolut consolidated ("Custom") statement — several current accounts in one PDF
  consolidatedPass: "Reconciled — all accounts match",
  consolidatedFail: "Out of balance — check the accounts below",
  consolidatedHeading: (n: number) => `Consolidated statement — ${n} account${n === 1 ? "" : "s"}`,
  consolidatedColumns: {
    account: "Account",
    count: "Transactions",
    range: "Opening → Closing",
    status: "Reconciled",
  },
  jumpToAccount: (label: string) => `Jump to ${label} transactions`,
  backToAccounts: "Back to accounts", // the way back, from an account's table to the summary

  // Multi-account: several bank accounts of one client, each reconciled on its own,
  // shown in one combined table (the "add another bank account" flow).
  multiPass: "Reconciled — all accounts match",
  multiFail: "Out of balance — check the accounts below",
  multiHeading: (n: number) => `Linked accounts — ${n} account${n === 1 ? "" : "s"}`,
  metaAccountsLabel: "Accounts",
  thAccount: "Account", // source column, always shown (single = the bank; multi = account labels)
  // Upload flow for adding accounts.
  addAccountButton: "+ Add another bank statement",
  accountBlockTitle: (n: number) => `Account ${n}`,
  accountLabelField: "Label (optional)", // shown above the label input, beside the bank selector
  removeAccount: "Remove account",
  accountFilesLabel: "Statement PDF(s)",

  eqOpening: "Opening balance",
  eqCredits: "Credits",
  eqDebits: "Debits",
  eqComputed: "Computed",
  eqClosing: "Closing balance",

  // Function returns the formatted difference string.
  discrepancyNote: (amount: string) =>
    `Difference: ${amount} — likely a missing or duplicated transaction, or a misread amount/column.`,
  // Soft case: the imbalance is fully explained by Revolut's hidden crypto-sell fees.
  discrepancyNoteCrypto: (amount: string, n: number) =>
    `Difference: ${amount} — caused by Revolut's hidden crypto-sell fees on ${n} row${n === 1 ? "" : "s"} (the bank shows the gross crypto value as money in but credits less to the balance). The extracted amounts match the statement exactly — this is the bank's figure, not an extraction error.`,

  metaBank: "Bank",
  metaTransactions: "Transactions",
  metaDuration: "Took",

  downloadCsv: "Download CSV",
  downloadExcel: "Download Excel",
  // The ▾ next to each download button: a native Save As dialog (pick the folder). Not the
  // default because a file saved this way doesn't show in the browser's Downloads panel.
  saveOptions: "More save options",
  saveAs: "Save as…",
  saveAsHint: "Choose the folder — the file won't appear in the browser's Downloads list",
  // Copies the same table as the CSV download, tab-separated, to paste into Excel.
  copyToClipboard: "Copy to clipboard",
  copied: "Copied ✓ — paste with Ctrl+Shift+V",
  // Tooltip on the Copy button. A plain Ctrl+V pastes the HTML flavour, which Excel restyles
  // (bigger font, wrapped text, tall rows); Ctrl+Shift+V keeps the values in the sheet's own format.
  copyHint: "Paste into Excel with Ctrl+Shift+V — keeps your sheet's formatting (plain Ctrl+V restyles the cells)",
  copyFailed: "Copy failed",

  // Extraction trace / model stats
  extractionHeading: "Extraction",
  attemptReconciled: "reconciled",
  attemptFailed: "failed",
  firstTry: "first try",
  fallbackTriggered: "fallback used",

  thDate: "Date",
  thDescription: "Description",
  thDebit: "Debit",
  thCredit: "Credit",
  thBalance: "Balance",
  thSource: "Source",
  thCategory: "Category",

  // Row-by-row balance check messages
  breaksHeading: (n: number) =>
    `${n} row${n === 1 ? "" : "s"} where the running balance doesn't add up — likely where the extraction broke:`,
  breaksHeadingCrypto: (n: number) =>
    `${n} crypto-sell row${n === 1 ? "" : "s"} where Revolut credits less than the printed amount (a hidden bank fee), so the running balance differs:`,
  breaksNone:
    "Every row's running balance adds up, yet the total is off. The error is likely a missing or extra row the statement's balance can't reveal, or the opening/closing balance.",
  breaksNoBalance:
    "This statement has no running-balance column, so row-by-row checking isn't available.",

  errorNoFile: "No file attached. Please attach a PDF.",
  errorNotPdf: "Only PDF files are accepted.",
  errorTooLarge: "File is too large (max 15 MB).",
  errorGeneric: "Processing failed.",
  errorUnknown: "Unknown error.",
  // Multi-account upload errors.
  errorBadAccounts: "Invalid account list.",
  errorTooManyAccounts: (max: number) => `Too many accounts (max ${max}).`,
  errorAccountNoFile: (label: string) => `Account "${label}" has no statement attached.`,
} as const
