/**
 * The app's feature list — what a user can do here, grouped by task.
 *
 * This is DATA, not UI copy (the page's labels live in `strings.ts`). Written for
 * accountants, not developers: say what the app does for them, never how a parser
 * works. Rendered by `app/features/page.tsx`; the header link sits behind Developer
 * view for now (the page goes public once it is ready to be seen).
 *
 * Convention: every new user-visible feature adds or updates an entry here in the
 * same commit (the changelog in `changelog.ts` records WHEN; this records WHAT).
 */

export type Feature = {
  name: string
  description: string
}

export type FeatureGroup = {
  title: string
  intro?: string
  features: Feature[]
}

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: "Reconcile bank statements",
    intro:
      "Upload PDF bank statements and get every transaction as structured data, checked by reconciliation.",
    features: [
      {
        name: "PDF upload",
        description: "One or many statements at once, up to 15 MB each — pick them or drag them onto the upload box.",
      },
      {
        name: "Automatic reconciliation",
        description:
          "For every statement the app checks opening balance + credits − debits = closing balance (to within 2 cents) and shows a clear pass / fail verdict. An amber verdict marks an out-of-balance fully explained by a known bank-side quirk (e.g. Revolut crypto spreads).",
      },
      {
        name: "Supported banks",
        description:
          "AIB, Bank of Ireland, permanent tsb and Revolut (personal statements, multi-currency bundles and consolidated \"Custom\" statements) are read exactly from the PDF. Any other bank — and scanned statements — are read by AI and still reconciled.",
      },
      {
        name: "Encrypted PDFs",
        description: "Password-protected exports such as Bank of Ireland's open directly.",
      },
      {
        name: "Clear and Cancel",
        description: "Start over without a refresh, or stop a run that is in progress.",
      },
    ],
  },
  {
    title: "Several statements of one account",
    intro: "Upload all the monthly statements of an account together.",
    features: [
      {
        name: "Chained into one series",
        description:
          "Statements are ordered by date and joined into one continuous transaction list, reconciled from the first opening to the last closing balance.",
      },
      {
        name: "Missing statements flagged",
        description:
          "A gap is reported when the balances don't carry over from one statement to the next, or when a whole period is missing between them.",
      },
      {
        name: "Duplicates detected",
        description: "The same statement uploaded twice (even under another name) is excluded and reported.",
      },
      {
        name: "Per-statement breakdown",
        description: "Each file with its transaction count, period and balance range.",
      },
    ],
  },
  {
    title: "Several bank accounts of one client",
    features: [
      {
        name: "Add another bank statement",
        description:
          "Add as many accounts as the client holds, each with its own bank, an optional label and its own PDFs.",
      },
      {
        name: "Independent reconciliation",
        description: "Every account is reconciled on its own; the overall verdict is that all of them balance.",
      },
      {
        name: "Combined table",
        description: "All accounts in one chronological table with an Account column, exportable together or per account.",
      },
    ],
  },
  {
    title: "Check the result",
    features: [
      {
        name: "Running balance",
        description: "Every row shows the balance after it, exactly as on the statement.",
      },
      {
        name: "Discrepancy pinpointed",
        description:
          "When a statement doesn't balance, the app names the exact row where the running balance breaks and links you to it; a floating navigator steps through all discrepancies.",
      },
      {
        name: "Source column",
        description: "Which file and page each transaction came from, so you can check it against the PDF.",
      },
      {
        name: "Full Revolut descriptions",
        description:
          "For Revolut statements the description holds everything printed under the transaction — who a transfer went to or came from, the merchant's full name and city, IBAN, card, fee and exchange rate — so you rarely need to open the PDF.",
      },
      {
        name: "Check mode",
        description: "Tick each row as you verify it against the statement; a counter shows how many are done.",
      },
      {
        name: "Financial period",
        description:
          "Slice the result to a year or a date range: the period is re-reconciled on its own and every export follows it.",
      },
    ],
  },
  {
    title: "Work with the table",
    features: [
      {
        name: "Sort and filter per column",
        description:
          "Spreadsheet-style menus on every column: text search on descriptions, amount ranges, a year → month → day picker on dates, value checkboxes on categories, and \"Remove blanks\" on debit, credit and category. Filters combine.",
      },
      {
        name: "Statement order",
        description: "The \"#\" column keeps the original order, so you can always restore it after sorting.",
      },
    ],
  },
  {
    title: "Categories",
    features: [
      {
        name: "Automatic categorization",
        description:
          "Optional: each transaction gets a category from a fixed list — keyword rules first, AI only for what the rules don't catch.",
      },
      {
        name: "Edit a category",
        description:
          "Click a category to pick another or type your own; the change applies to every row with the same description.",
      },
    ],
  },
  {
    title: "Expenses",
    features: [
      {
        name: "Match an expenses file",
        description:
          "Upload an expenses file — CSV or Excel (supplier, date, amount…) — alongside the statements, or paste the expense rows straight from Excel with Ctrl+V; each expense is matched to a statement debit by exact amount, supplier name and a date within 7 days. Suppliers the bank shows under another name (e.g. CSS LTD ↔ CITYSAWSERVICE) are linked by a built-in alias list, and suppliers paid well after their invoice (e.g. eFlow, up to 25 days) by a late-payment list. Shops with a store-credit account (e.g. Screwfix, where a return is credited to the next purchase) are matched even when the bank charged less than the receipt — those matches are flagged TBC.",
      },
      {
        name: "Found / not-found report",
        description:
          "For each expense: whether it was found, on which account and date, how many days after (or before) the expense date the bank posted it, the bank's description and the amount actually debited — so a match is reviewable without opening the PDF. Matches worth a second look (an unusual date gap, a charge rounded by a few cents, an expense lower than the bank charge because personal items were removed from the receipt, a Screwfix receipt partly paid from store credit, or several possible debits) are flagged TBC with the reason. Unmatched expenses are the list to review.",
      },
      {
        name: "Report export",
        description:
          "The report as CSV or Excel, with every original column of your expenses file kept intact. Run it again on a report the app made earlier and its columns are updated, not added a second time.",
      },
    ],
  },
  {
    title: "Export",
    features: [
      {
        name: "Copy to clipboard",
        description:
          "Copy any table — transactions, an account or the expense report — with its header row and paste it straight into your Excel sheet with a plain Ctrl+V, one value per cell, one line per row — amounts land as numbers shown 10000.00. Like the downloads, it follows the Financial period (pick 2023, copy only 2023) and ignores the column filters.",
      },
      {
        name: "CSV",
        description: "Transactions with Account, #, Date, Description, Debit, Credit, Balance, Category and Source columns.",
      },
      {
        name: "Excel workbook",
        description:
          "One .xlsx per result — Summary, Combined, one sheet per account and Expenses — with real dates and amounts (sortable, summable, shown as 10000.00) and a frozen header.",
      },
      {
        name: "Download or Save as",
        description:
          "Download buttons save straight to your browser's Downloads, ready to open from there; the ▾ next to each one offers Save as… to choose the folder (it reopens where you last saved — such files don't appear in the Downloads list).",
      },
    ],
  },
  {
    title: "Re-import a previous export",
    features: [
      {
        name: "Load a reconciled CSV or Excel",
        description:
          "Bring back a file the app exported earlier — or paste the rows straight from Excel with Ctrl+V (expense rows pasted the same way go to the expenses) — and it is rebuilt and re-reconciled in the browser: no PDF, no AI.",
      },
      {
        name: "Keep your edits",
        description:
          "Categories you typed in the spreadsheet are kept, and the original file and page of each row survive the round trip.",
      },
      {
        name: "Match against expenses later",
        description: "Re-imported accounts can be matched to an expenses file (CSV or Excel) just like a fresh reconciliation.",
      },
    ],
  },
  {
    title: "Appearance",
    features: [
      {
        name: "Light and dark theme",
        description:
          "The app follows your device's light or dark setting by default; the switch in the header forces Light or Dark instead, and the browser remembers the choice.",
      },
    ],
  },
]
