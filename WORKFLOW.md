# Working guide

> Practical playbook for working on this repo — written so a **new Claude Code
> session (or contributor) can pick up and work the same way** that produced the
> current parser/reconciliation quality. Read this together with `CLAUDE.md`
> (which has the product context and architecture); this file is the *how we work*
> and the *bank-parser reference*.

---

## RULE 0 — keep the docs up to date

**Whenever you change behavior (parsers, reconciliation, pipeline, UI, config),
update `CLAUDE.md` and this `WORKFLOW.md` in the SAME change.** Treat docs drift as
a bug. If you discover a new statement quirk or a gotcha, write it down here so the
next session doesn't rediscover it. A notable, user-visible change also gets one
sentence in `lib/changelog.ts` (the in-app `/changelog` page, linked from the header
in Developer view) under that day's entry, and a new user-visible feature also
adds/updates its entry in `lib/features.ts` (the `/features` page; linked in Developer
view for now, to go public later).

---

## How to work here (replicate this in any new session)

- **Small, supervised steps.** One focused change at a time. Show the diff and a
  one-line *what / why* before applying. Run `npm run build` after each change and
  keep it green.
- **After a parser change, OFFER the regression harness.** Whenever you create or
  modify a parser, ask whether to run `npm run test:statements -- <bank>` and report
  the diff vs the saved baseline BEFORE committing (see "Regression harness" below).
- **Language.** The founder writes in **Romanian**; all code, comments, UI copy,
  and docs stay in **English**. UI strings are centralized in `lib/strings.ts`.
- **Diagnose from the real data before coding.** For any extraction/reconciliation
  bug, look at the actual PDF token positions first (see the diagnostic recipe),
  then propose a fix. Don't guess at causes.
- **Reconciliation is the ground truth, never a box to tick.** Do NOT back-compute
  amounts from the running balance just to make it pass — that would mask real
  extraction errors, and catching those errors is the whole product. Extract
  faithfully; let reconciliation flag.
- **Flag, don't auto-correct.** Where the *bank's own* numbers are inconsistent
  (e.g. crypto spreads), keep the faithful extraction and surface it clearly (see
  the "soft" verdict) instead of silently adjusting amounts.
- **Validate against real statements AND the bank's own CSV export.** Match
  transaction count, opening/closing, and Σcredits/Σdebits to the cent. Caution: a
  bank CSV may merge multiple accounts (e.g. current + savings) into one file —
  compare against the correct series, not the merged total.
- **Money in integer cents**, reconciliation tolerance ±2 cents (see `CLAUDE.md`).

---

## Deterministic parser methodology

The per-bank parsers (`lib/core/*-parser.ts`) read the PDF's text with exact x/y
positions (via pdfjs) and map each token to a column by its **X anchor**. This is
100% reproducible, unlike AI extraction. To fix or add a parser:

1. **Dump token positions** for the failing page(s): for each line print `x0`,
   `x1`, font `size`, and the text; group tokens into lines by Y (tol ≈3pt);
   classify main rows (size ≥7) vs sub-rows (size ≈4.5).
2. **Compare the printed column-header X positions** to the parser's anchors —
   columns can shift by template / locale / page width.
3. **Run the reconcile replica** and `findBalanceBreaks` to see exactly which rows
   break and by how much (the deltas usually point straight at the cause).
4. Fix → `npm run build` → re-dump/re-reconcile → confirm against the bank CSV.

### Diagnostic scripts (temporary — recreate when needed, delete after; don't commit)

Throwaway Node ESM scripts kept in the **repo root** (so `import "pdfjs-dist"`
resolves against `node_modules`). They mirror `lib/core/pdf-loader.ts`: install a
minimal `DOMMatrix` polyfill, `import("pdfjs-dist/legacy/build/pdf.mjs")` + the
worker as a side-effect, then `getDocument({ data, disableWorker: true,
disableFontFace: true, isEvalSupported: false })`.

- `diag-revolut.mjs` — replays the Revolut parser logic and prints
  opening/closing, Σcredits/Σdebits, PASS/FAIL, and balance breaks. **Keep it in
  sync with `revolut-parser.ts`** (it has its own copy of the column logic; if they
  drift, the diag lies).
- `diag-rows.mjs` — full token dump for a page range: `node diag-rows.mjs <pdf>
  <fromPage> <toPage>`.
- `csv-check.mjs` — quote-aware CSV parser that totals a Revolut CSV export
  (FINALIZAT rows: count, Σ in/out, first/last balance) for cross-checking.

These are for **positional debugging of one statement**. For *regression* checking
across the whole corpus, use the harness below (don't hand-roll throwaway loops).

---

## Regression harness (`npm run test:statements`)

A permanent harness that runs every real statement through the SAME code path the app
uses and compares the result to the last accepted snapshot, so a parser change that
breaks a previously-good statement is caught immediately.

- **Runner:** `scripts/test-statements.mts` (run via `tsx`). It reuses production code —
  `extractAndReconcile` / `extractConsolidated` (`lib/core/pipeline.ts`) +
  `findBalanceBreaks`/`isExplainedByCryptoFees` (`lib/core/verification.ts`) — so it can
  never drift from the app (unlike the diag replicas above).
- **Scope:** deterministic parsers only (`revolut`, `revolut-consolidated`, `aib`, `boi`).
  AI banks (PTSB/Other) are excluded — non-deterministic + cost API. Add a bank by adding
  one entry to the `BANKS` array in the runner.
- **Data lives OUTSIDE git** (all gitignored): input PDFs in `statements/<bank>/…`,
  results in `.reconcile/` — `baseline.json` (accepted records), `snapshots/<key>.csv`
  (the accepted ROWS, human-readable), and `last-run.json` (latest run, overwritten —
  no timestamped history). Override the input root with `STATEMENTS_DIR` if needed.
- **Commands:**
  - `npm run test:statements` — all banks · `-- <bank>` — just one (the changed parser's).
  - `-- --update-baseline` — accept the current result as the new reference.
  - `-- --open` — also open the HTML report in the browser when the run finishes.
- **HTML report (the UI):** every run writes a self-contained `.reconcile/report.html`
  (generated by `scripts/report.ts`) — colour-coded status badges, summary cards, and
  client-side filtering (by status/bank + path search); consolidated shows per-account
  chips, and a CHANGED-RECON row is highlighted. Open it via the `file://` link the run
  prints, `npm run test:report`, or the `--open` flag. It's a dev/local artifact only
  (gitignored; nothing in `app/`, never shipped to production).
- **Per-statement status:** `pass | soft | fail | no-tx | error` (consolidated reports
  per account). **Diff vs baseline:** `NEW` · `UNCHANGED` · `CHANGED-CONTENT` (extraction
  differs but still reconciles — informational) · `CHANGED-RECON` (reconciliation outcome
  changed — the regression signal) · `MISSING`.
- **Row-level diff on regression:** on any `CHANGED-CONTENT`/`CHANGED-RECON` the run prints
  the changed rows (`+`/`-`) vs the saved CSV snapshot, so you see WHAT moved, not just a
  hash flag. The snapshot is the accepted rows; it is refreshed under the same policy as
  the baseline (NEW / first-seen / `--update-baseline`), never on an unaccepted change. The
  full reusable CSVs live under `.reconcile/snapshots/` for opening/diffing by hand.
- **Baseline policy:** NEW statements are recorded automatically (first time seen = the
  reference). CHANGED / MISSING are only written with `--update-baseline`, so a real change
  is a conscious decision. Exit code is non-zero on any `CHANGED-RECON`, `MISSING`, or
  `error`.
- **Workflow:** after a parser change, run `-- <bank>`, eyeball the diff; if every change
  is intended, re-run with `--update-baseline` to lock it in, then commit.

### Performance baseline (`npm run test:perf`)

The timing counterpart to the correctness harness above. `scripts/test-perf.mts` times the
DETERMINISTIC path (`extractAndReconcile`, no AI, warm process, 3 runs after a warm-up) on a
few representative real statements and flags a speed regression — average >25% slower AND
>50ms absolute — vs a saved baseline.

- **Baseline:** `.reconcile/perf-baseline.json` (gitignored). Timings are machine-specific,
  so the baseline is **per-machine, never committed**: the first run on a machine writes it;
  `-- --update` rewrites it after an intended change. Missing statement files are skipped
  (not an error), like the correctness harness.
- **Also asserts reconciliation** still passes (a `RECON-FAIL` fails the run), so it can't
  silently time broken extraction. Exit code is non-zero on any regression/failure.
- **Reference numbers (warm, local):** Revolut full-year ≈3170 tx ~5.3s (heaviest —
  dominated by tx count, ~1.7ms/tx), BOI 320 tx ~0.4s, AIB 82 tx ~0.08s; typical
  sub-500-tx statements are sub-second. Extraction is the ONLY speed-critical path; the
  UI/route work (period slicing, `#` column, sort/filter, `stampBank`) is outside it.

---

## Per-bank parsers (general)

All deterministic parsers (`lib/core/*-parser.ts`) share the same shape. These
rules apply to **every** bank; each bank's exact column anchors and quirks are
documented per-bank in `CLAUDE.md` (keep them there, balanced across banks).

- **Map tokens to columns by X anchor** (Date / Description / Money out / Money in
  / Balance). Anchors are per-bank; some banks' columns scale with page width, so
  either detect anchors from the header row (AIB/BOI) or normalize each token's X by
  `referenceWidth / pageWidth` before matching (Revolut — one template is 560pt wide
  instead of ~595pt, which shifts every column outside the tolerance).
- **Main vs sub rows by font size** — amounts come only from main rows; sub-rows
  (counterparty, reference, fee, FX rate, …) never contribute amounts. Revolut
  appends their TEXT to the description (`main · detail · …`, `DETAIL_SEPARATOR` in
  `lib/core/description.ts`), plus a main description's wrapped second line; anything
  that groups or classifies rows (categorization, the merchant key, expense supplier
  matching) must read `mainDescription(...)`, never the full text — details carry
  per-row references/ids and place names.
- **Amounts** — `parseAmount` handles both number formats (English `1,234.56` and
  European `1.234,56`; rightmost separator = decimal). Money tokens are recognized
  by a currency symbol (€/$/£) or a 3-letter code suffix (e.g. `RON`).
- **Dates** — `toIsoDate` accepts day-first AND month-first orders. Check BOTH in
  whatever decides "is this line a transaction row" too, not just in the parse — a
  row test that assumed day-first made a whole consolidated statement yield 0 rows.
- **Start / skip / stop** — begin after the transaction-table header; skip
  per-statement summary/recap rows (a value in the opening-balance column). A single
  PDF may concatenate **several current-account periods**, each ending with a
  "Reverted" tail (no Balance column → its rows are skipped automatically), so do
  NOT stop at reverted — the next period re-syncs at its table header and chains by
  balance. **SKIP SEPARATE-account sub-statements** (savings/deposits/pockets/vaults —
  `isSeparateAccountSection`), which carry their own balance series, and RESUME at the
  next current-account title (`isCurrentAccountSection`). Do **not** treat the first
  one as a permanent stop: Revolut interleaves them (Account → Pockets → Account →
  Pockets), so stopping silently truncates the statement — and a truncated balance
  series still reconciles, so it passes with a clean ✓ on partial data.

Per-bank status (specifics → `CLAUDE.md`):

- **Revolut** (`revolut-parser.ts`) — RO/EN/RU, EUR/RON/GBP, both number & date
  formats (incl. Cyrillic months), summary-row handling, multi-period PDFs (reverted
  tails skipped, periods chained by balance), and separate-account SKIP/RESUME
  (savings/deposits "Deposit transactions"/"Depuneri"/RU "Операции пополнения",
  pockets/vaults "Buzunare"/"Seifuri"/RU "сейф"/"кошельк", sub-accounts
  "contul pentru …"/"account for …"/RU "счету пользователя …"). The savings word is
  gated by font size so the everyday "Пополнение счета" top-up *transactions* don't
  match. `isCurrentAccountSection` ("Account transactions from" / "… din cont de la" /
  "Операции по счету с") resumes extraction and is tested FIRST — each locale's
  sub-account title shares a prefix with it and only the continuation differs.
  **Page-width normalization**: token X is scaled by `595 / pageWidth`, so the
  narrow 560pt template (money-out at x0≈316 instead of 335) matches the same anchors.
  **Glued description+amount tokens** (pdfjs emits an outgoing "Перевод SWIFT
  … 607,00€" as ONE item gluing description + amount in a money column) are split by
  `splitGluedAmount` so the amount is counted; a pure code-currency amount with no
  description (e.g. "168.99 RON") is left in place so summary rows still skip.
  Multi-currency bundles ("Extras EUR" + "Extras GBP" in one PDF) ARE handled —
  `parseRevolutAccounts` splits pages by header currency and `extractRevolut`
  reconciles each currency separately (per-account result, like consolidated).
  **Full descriptions**: the text of every sub-row (counterparty, reference — the
  Revolut user's name on "Transfer to a Revolut user" —, card, fee, FX rate + the
  original-currency amount, IBAN, transaction id) is appended as `main · detail · …`,
  and a main description wrapped onto a second line is joined back; geometry and the
  wrap rules are in CLAUDE.md. Amounts stay main-row-only. The main description's
  amount filter is `isPureAmount` (whole token is an amount), not `isCurrencyToken`,
  which dropped names like "55 BARBER SHOP". The consolidated parser does NOT do
  this yet (its wrapped second lines, e.g. "… SINGH" + "BRAR", are still lost).
  NOT handled: the Revolut CSV/Excel export rendered as PDF (single signed Amount
  column → no-tx; a distinct format).
- **Revolut consolidated / "Custom"** (`revolut-consolidated-parser.ts`) — a
  SEPARATE parser (bank `revolut-consolidated`): one PDF with many accounts and a
  different layout (signed amount column + Balance, no debit/credit). MVP = current
  accounts only (EN/RO/RU), each reconciled per-account and shown as its own
  detailed, separately-exportable (CSV) table (the summary table's account name links
  down to it — `jumpToAccount` — and each account links back up to the summary from its
  header, except the first, which sits under the summary — `jumpToSummary`); savings/crypto deferred. Recognizes
  BOTH personal and JOINT current accounts ("Cont comun"/"Joint Account"/"Совместный
  счет") — a user can hold both in one currency. A PDF with NO current-accounts
  section (savings/crypto-only or empty period) reports `currentAccountsSection:
  false` → `allReconciled: true` (nothing in scope), NOT a fail. Transaction rows are
  detected by a date cell in EITHER order — day-first ("5 Mar 2025") or month-first
  ("Mar 5, 2025", the newer template); requiring day-first yielded 0 rows on a whole
  real statement. The **section title itself varies by RO template**: "Conturi curente
  Extrasuri de tranzacționare" AND (the `ro-md` template) "Conturi curente Extrase
  pentru tranzacții" — `SECTION_START` matches "extras(uri|e) (de|pentru) tranzac", so
  the SUMMARY title ("Conturi curente Rezumate") still doesn't. Matching only the first
  wording meant the section was never entered: 0 accounts + `currentAccountsSection:
  false`, reported as a silent "nothing in scope" **pass** on a PDF holding a full year
  of transactions — the same danger class as a truncated-but-reconciling series.
  `SECTION_STOP` also matches "criptomonede" (RO doesn't spell it "crypto"); crypto rows
  carry date+amount+balance, so otherwise they would append to the LAST current account.
- **AIB** (`aib-parser.ts`) — per-page anchors detected from the header (columns
  scale with page width), glued `dr` overdraft, balance-forward per page.
- **BOI** (`boi-parser.ts`) — Payments-out / Payments-in columns, `OD` overdraft,
  subtotal checkpoints.
- **PTSB** (`ptsb-parser.ts`) — anti-extraction font ("AllAndNone"): amounts aren't
  text, so the digit cipher is solved from balance arithmetic (unique solution ⇒
  reconciles). Dates via a fixed month table, read from each row's OWN date cell.
  Overdrawn balances carry a trailing " <marker>" glyph (stripped, sign kept — as with
  BOI's "OD" / AIB's "dr"). Rows carry `page`, `descriptionKey` and `openingDate`.
  Descriptions decode only partially and are completed by the AI layer below. Falls
  back to AI if the solve isn't unique.
- **PTSB descriptions** (`ptsb-descriptions.ts`, ROUTE-level) — the hybrid half: a
  vision pass reads the descriptions off the rendered pages and grafts them onto the
  parser's rows, accepting a reading ONLY when that row's Withdrawn/Paid In agree to
  the cent. Numbers, dates, balances and row order are never touched, so
  reconciliation cannot be affected; a failed chunk or missing key just leaves the
  partial decode. Always on for PTSB. See the section below.

**Transaction provenance.** Every deterministic parser stamps each row with `page`
(1-based PDF page); `extractAndReconcileMany` stamps `sourceFile` when combining
several PDFs. The UI table + CSV show a **Source** column ("file.pdf, page 23") via
`transactionSource()`. The AI path leaves `page` unset (chunked pages) → file only.
These fields don't affect reconciliation or the harness fingerprint, so a new parser
must set `page` but it won't change the regression baseline.

**Multi-PDF combine.** `extractAndReconcileMany` merges several PDFs of one account.
**Ordering is CHRONOLOGICAL by each statement's transaction date range** (in
`combineStatements`), NOT by the balance chain — whole statements are sorted, rows
within a statement stay put (running balance intact). This matters because banks with
**sporadic balances** (AIB prints the balance only at block checkpoints, so many rows
carry 0) mis-chain when ordered closing→opening: the statements came out in file/alpha
order and the wrong endpoint got picked, so the account failed reconciliation. Sorting
by date fixed both order AND reconciliation (AIB 589 / AIB 662 were off-by, now pass).
**Gap detection runs on that chronological order**, with TWO triggers between consecutive
statements: (a) **balance break** — this closing ≠ next opening; OR (b) **date jump** —
the seam between one statement's period END (last tx) and the next's period START exceeds
an adaptive threshold (`max(0.5 × median statement span, GAP_MIN_DAYS=25)` days), i.e. ≈ a
whole period is missing. `fullyChained` = no gaps. Two reasons: (1) the OLD approach
re-derived order from the balance chain (segments) and produced FALSE gaps when a value
REPEATED as both an opening and a closing — AIB 589 both opens at 0 and later closes at 0,
so head-detection linked October's closing 0 to January's opening 0 and flagged a spurious
gap; chronological-adjacency removed those (AIB 589 now `fullyChained`). (2) A missing
statement that nets to ZERO is INVISIBLE to the balance chain (neighbours still chain
…0→0… and reconcile) — only the date jump reveals it. **CRITICAL: the seam uses each
statement's DECLARED opening date (`StatementData.openingDate` = the BALANCE FORWARD /
OPENING BALANCE row date, captured by the AIB/BOI parsers), NOT its first transaction** —
a statement can open then stay dormant for weeks. Real trap: AIB 662's Feb statement OPENS
22 Aug 2024 (balance 0) but its first posting is 2 Dec — a 116-day dormancy INSIDE one
statement, NOT a hole between statements (the Aug and Feb statements are contiguous, seam
14 days). Using the first transaction made this a FALSE gap; `openingDate` fixes it (AIB
662 is `fullyChained`, reconciles, nothing missing). A missing statement WITH movements
also breaks the balance chain AND fails reconciliation, so it's caught twice over.
(Residual: a statement dormant at its END could rarely false-positive — period end = last
tx — hence "possible"; future upgrade = also capture the declared closing date.)
Revolut/consolidated don't set `openingDate` → fall back to first tx. Duplicates are matched by
CONTENT (`contentKey` = opening/closing + every transaction), so the same statement
uploaded under a different name is caught; the copy is excluded and reported in
`duplicates[]`. Empty statements (0 tx) are never flagged as duplicates. The regression
harness (643) is unchanged by both switches (gaps/`fullyChained` aren't fingerprinted;
correctly-chained sequential statements already had date-order == chain-order).

**Categorization** (`categorization.ts`). A separate post-reconciliation step that sets
each transaction's `category` from a fixed list. Layer 1 = ordered keyword RULES (zero
AI, ~55% of rows on the test set), calibrated on real descriptions; Layer 2 = Gemini on
the UNIQUE remaining descriptions in parallel batches, applied back to all matching rows.
It runs only when the UI `categorize` toggle is on (in `app/api/extract/route.ts`), never
touches reconciliation, and is NOT in the pipeline/harness path. Adding a keyword rule:
edit `RULES` (order matters — first match wins; use `\b…\b` where a substring would
over-match). Toggling categorization off makes zero AI calls. Categories are editable
inline in the UI via a styled combobox (`app/category-combobox.tsx`, menu portalled to
`<body>` to escape the table's `overflow: hidden`): pick from the list OR type a custom
category; the change propagates to every row with the same normalized description
(`catOverrides`, client-side only) and flows into the CSV — purely informative, never
touches reconciliation.

**Per-column sort + filter (BACKLOG 1.3).** The main table's headers each open an
Excel-style dropdown (`app/column-filter.tsx`, portalled to `<body>`): sort asc/desc + a
type-specific filter (text contains, category checkboxes, a Year→Month→Day date tree, numeric
min/max). The **`#` (`row`)** column is **sort-only** (a `type: "sort"` ColumnFilter, no filter
body) — it sorts on the 1-based STATEMENT-ORDER index (`idx` in `applyView`, not a field), so
sort-asc restores statement order after you've sorted by something else.
**Manual verification tick (BACKLOG 2.1).** A "Check mode" toggle (off by default) reveals a
leading checkbox column on the main table to mark rows "verified" while checking against the PDF
(subtle green wash + a "X of Y verified" counter). State is a client-side `Set` of original row
indices (`verified`), session-only, purely visual — never touches data/categories/reconciliation;
ticks survive filtering/sorting.

Column filters combine with AND; one sort key at a time. Pure logic in `app/table-view.ts`
(`applyView`); `app/page.tsx` derives `displayRows` from `viewData.transactions` (filter +
sort a COPY, keeping each row's original index). PURELY presentational — reconciliation, the
verdict, the balance-break check and the CSV always use `viewData` in original order. "Clear
all filters" resets it; a discrepancy jump clears it first so the target row is visible.

When adding a bank, follow the rules above and record its anchors/quirks in
`CLAUDE.md`.

### Bank-side inconsistencies → "soft" verdict (general)
Sometimes a **bank's own** printed figures don't add up (the running balance
differs from the printed money in/out) through no extraction error. Keep the
faithful extraction; detect the case and let the UI show a softer "explained"
verdict instead of a hard failure — never auto-correct amounts. Current example:
`isExplainedByCryptoFees` in `lib/core/verification.ts` (Revolut crypto-sell
spreads, where the gross crypto value is shown but only the net hits the balance).

---

## Gotchas

- **IDE-open files get clobbered.** If a source file (e.g. `revolut-parser.ts`) is
  open in the editor, the editor's stale buffer (and its on-save linter, which
  strips semicolons here) can overwrite edits made on disk. After editing such a
  file, **reload it from disk in the editor (Revert File)** before re-testing. This
  bit us repeatedly — if a fix "didn't take", check the on-disk file first.
- **pdfjs on serverless** — see `CLAUDE.md`: lazy load via `pdf-loader.ts`,
  `DOMMatrix` polyfill, worker imported as a side-effect, `disableWorker: true`,
  pass a **copy** of the bytes (pdfjs detaches them), `serverExternalPackages` in
  `next.config.ts`.
- **Scanned / image-only PDFs → no text layer.** pdfjs extracts **0 text tokens**,
  so EVERY deterministic parser returns `no-tx` — this is NOT a parser bug, there's
  nothing to read positionally. Diagnose with a quick read-only pdfjs token count
  before touching a parser (e.g. `statements/BOI/2/*` are all scans). Scanned
  statements need the **AI vision path** (Gemini OCRs the image) + reconciliation;
  the deterministic harness correctly marks them `no-tx`.
- **Anti-extraction fonts (PTSB) → digits absent from the text layer, SOLVED by
  arithmetic.** PTSB's body uses the **"AllAndNone"** CFF CIDFont whose ToUnicode is
  poisoned: **0 digit mappings out of 1315** targets, no glyph names. So amounts can't
  be read as text or by glyph name. BUT the column positions are clean and a Balance
  prints on ~every row, so `ptsb-parser.ts` decodes the digit cipher from the balance
  ARITHMETIC (each amount is linear in the unknown digit values; the running-balance
  equations make the symbol→digit bijection unique), validated by reconciliation. The
  AllAndNone code→letter map is constant across statements (month table + best-effort
  descriptions). Lesson: a poisoned font isn't necessarily a dead end — if a numeric
  invariant (running balance) is present, the cipher can be solved deterministically.
  Two follow-on traps, both found by the harness on new statements:
  - **The overdraft marker.** An overdrawn balance prints as "123.45 <glyph>". The
    space made the cell fail the money-cell test, so the row lost its balance, the
    closing balance stalled at the last positive one, and the statement failed by
    exactly the movements after it. **`findBalanceBreaks` cannot catch this class of
    bug in PTSB**: the parser writes the RECONSTRUCTED running balance onto each row,
    so the series is self-consistent by construction. Compare the PRINTED balance with
    the running one when diagnosing PTSB, not the rows against themselves.
  - **The Details column starts left of its own header.** Measured: date cell at
    x0 ≈ 30-35, details text at x0 ≈ 70, "Details" header at ~124. Splitting on the
    header swallowed the description into the date cell, which fed digits to
    `decodeDate`; its month lookup then failed and the row silently INHERITED the
    previous row's date. Split on the measured gap between the body clusters, never on
    the header label — the same lesson AIB/BOI teach for the money columns.
- **AI fallback on empty.** In the app, when a parser returns 0 transactions the
  pipeline falls back to AI vision (`PipelineOptions.allowAiFallback`, default true).
  The harness passes `allowAiFallback: false` → it never makes AI calls and keeps
  unreadable layouts as a deterministic `no-tx`.
  - **Exception — valid empty statement.** 0 tx ≠ always unreadable. A dormant /
    no-activity month is a real statement with no postings. Before falling back, the
    pipeline returns the result as a **PASS** when it **reconciles** (opening ==
    closing) AND a **real balance was read** (`openingBalance !== 0 ||
    closingBalance !== 0`) — no AI call. The "balance ≠ 0" gate separates a genuine
    empty month (e.g. 383.35/383.35) from an unreadable PDF (parser finds nothing →
    0/0 → still falls back). In the harness, such a statement now shows **`pass`**
    (not `no-tx`); `no-tx` is reserved for 0 tx that did NOT reconcile.
- **Encrypted bank PDFs.** Some banks (notably **BOI**) export statements
  permission-encrypted with an EMPTY user password. **pdfjs decrypts them
  transparently**, so the deterministic parsers read them with no special handling.
  **pdf-lib cannot** (it refuses encrypted PDFs, and `ignoreEncryption:true` only
  skips the check — it does NOT decrypt the streams, so the chunks come out
  corrupt). pdf-lib is used ONLY on the AI path (`pdf.ts` splitting); there, an
  encrypted PDF now throws a clear, actionable error pointing the user to select the
  supported bank (deterministic reader). Net effect: encrypted statements of a
  supported bank just work via the deterministic parser; the AI path stays honest.
- **Test statements** live (gitignored) under `statements/<bank>/…` inside the repo
  — moved there from `D:\work\statements`. All Revolut RO/EN/RU + consolidated, and
  AIB/BOI current/business/saving statements reconcile — including AIB and BOI **loan**
  statements (all-overdraft balance chains; AIB loans open with "OPENING BALANCE"),
  BOI **no-activity months** (only BALANCE FORWARD → 0 tx, opening == closing →
  `pass`), and BOI **permission-encrypted** PDFs (pdfjs decrypts them).
  AIB credit-card layouts and scanned PDFs stay `no-tx` (no parser / no text layer).
- **Cancelling a run.** The UI's Cancel aborts the XHR; the route forwards `req.signal`
  as an optional `signal` down to every Gemini call (`PipelineOptions.signal`,
  `CategorizeOptions.signal`, `fillPtsbDescriptions` opts). In `gemini.ts` a cancelled
  signal aborts the in-flight `fetch` and throws `RequestCancelledError` — a
  `FatalGeminiError`, so the retry loop neither retries nor sleeps. Everything that
  makes AI calls should keep threading `signal` through (a new AI step that ignores it
  keeps running after the user has gone). `signal` is optional and the harness/tests
  never set it, so nothing deterministic changes. On a serverless host the signal only
  fires if the platform forwards the client disconnect; if it doesn't, behaviour is
  simply today's (the function runs to completion, result discarded) — fail-soft.
  Verified headless: a pre-aborted signal makes 0 fetches; a mid-flight abort cuts the
  fetch and makes no retry.

---

## Multiple bank accounts (multi-account, BACKLOG 3.1)

One client with several accounts → upload them together, reconcile EACH on its own,
show ONE combined table with the account label as the first column. **Reduced scope
(confirmed): NO transfer detection, NO cross-account reconciliation.** (An earlier,
larger attempt with transfer matching + badges was reverted by the user.)

- **Module split (client/server).** `app/page.tsx` is `"use client"`, so anything it
  imports at runtime lands in the browser bundle. Keep the pure helpers
  (`dedupeLabels`, `mergeAccounts`) in **`lib/core/multi-account.ts`** — it imports ONLY
  `type`s (erased), never `pipeline.ts`/pdfjs/gemini. The orchestration
  (`extractAccounts`) lives in **`lib/core/multi-account-extract.ts`** and is imported
  ONLY by the API route. Breaking this pulls the pdfjs worker + Gemini into the client
  bundle.
- **Dispatch** (`extractAccounts`): per account — `revolut-consolidated` →
  `extractConsolidated`; single-file `revolut` → `extractRevolut` (a multi-currency
  bundle splits into one logical account per currency); N files → `extractAndReconcileMany`
  (chaining + gaps + duplicates); else → `extractAndReconcile`. Each account runs in
  `Promise.all`, wrapped so a failure re-throws with the label prefixed. Labels are
  deduped AFTER the currency split. `sourceFile` is backfilled on single-file accounts.
- **Merge** (`mergeAccounts`, client-side): interleave all rows by ISO date (stable;
  ties by account order then row order), stamping each with `accountLabel`. The combined
  table reuses the existing single-table stack by pointing `transactions` at these rows;
  the merged index IS the row's "original index" (ids/highlights/category-cell/check-mode
  stay tied to it). `viewData`/`r`/balance-breaks stay on the single path (null in multi).
- **Hidden in multi mode**: the standard verdict/equation, balance-breaks + "Next discrepancy",
  and the dev trace/corrections (all per-extraction). The verdict comes from the per-account
  summary; `allReconciled` = every account with transactions reconciles.
- **Financial-period bar IS shown in multi mode**: selecting a year/range slices EACH account
  (`slicePeriod`, `lib/core/period.ts`) and RE-RECONCILES it (opening/closing from that account's
  running balance) — so the per-account verdicts, the combined table and every CSV reflect the
  period, exactly like a single statement (`displayMulti` in `page.tsx`). The per-file breakdown
  shows only for the full period. Test: `npm run test:period`.
- **API**: `accounts` JSON `[{bank, label}]` + files under repeated `account-<i>` keys
  (caps: 8 accounts / 60 files total / 40-char labels), backward-compatible with
  `file`/`files`. Returns `{ multi: { accounts, allReconciled }, fileName, categorization }`.
- **CSV / "Account" column**: `toCsv` prepends an **"Account"** column ONLY when a row carries
  `accountLabel`. The extract route stamps `SHORT_BANK_LABELS[bank]` on single-account
  statements (so the column is ALWAYS shown in-app, even for one bank) and multi-account
  carries per-account labels. The deterministic CORE never sets `accountLabel`, so every
  harness CSV (taken from the core, not the route) has no column and stays byte-identical.
  `Transaction.accountLabel` is display-only and NOT part of the reconciliation fingerprint.
  In the UI the column shows whenever any row has a label (`showAccountCol` in `page.tsx`).
- **CSV "#" column**: the UI export (`saveCsv` in `app/save-file.ts` →
  `toCsv({ rowNumbers: true })`) adds a **"#"** column after Account = the 1-based
  statement-order index, so order can be restored after sorting the file (running balance is
  only valid in that order). Harness calls `toCsv` without the flag → snapshots unchanged.
  Forward-compatible with a future CSV re-import.
- **Copy to clipboard (primary)**: first in every table toolbar (chip; downloads are links
  after it). Tab-separated with the header row, to paste into Excel. Same rows as the
  download (Financial period); column filters / sort are ignored on purpose. Also an HTML
  flavour (`csvToHtmlTable`, `mso-number-format` 0.00 on Debit/Credit/Balance) so Excel
  pastes amounts as 10000.00 numbers, not General 10000. A `<style>` block
  (`td{white-space:nowrap;font-size:11pt}`) makes a **plain Ctrl+V** paste cleanly — without it
  Excel applied its HTML defaults (Wrap Text, bigger font, tall rows, dates as ####). Verified
  by the user in real Excel 2026-12-01; the button no longer advises Ctrl+Shift+V.
  **Constant width**: all three labels (Copy to clipboard / Copied ✓ / Copy failed) are
  always rendered, stacked in one grid cell; the inactive ones are `visibility: hidden`, so
  the button keeps the width of the longest label instead of shrinking after a click.
- **Exports = Download + "Save as…" (▾)**: all "Download CSV" / "Download Excel" buttons are
  `<DownloadButton>` (`app/download-button.tsx`) calling `saveFile(fileName, kind, produce,
  saveAs)` (`app/save-file.ts`). The button = classic hidden `<a download>` (file shows in the
  browser's Downloads panel, openable — files written via the File System Access API never do,
  which is why Save As is NOT the default). The ▾ (only where `showSaveFilePicker` exists,
  Chrome/Edge) → "Save as…": native Save As dialog, `id: "statement-exports"` reopens the last
  folder used (CSV and Excel share it). The picker opens FIRST, `produce()` builds the bytes
  only after the user confirms (a big workbook must not outlive the click's activation
  window); `onSave` must call `saveFile` synchronously from the click. Cancel = nothing saved,
  no error; a refused call → falls back to the download. Browser-only, so it lives in `app/`;
  `lib/core/verification.ts` keeps only the pure `toCsv`.
- **Excel export**: `lib/core/excel.ts` (PURE builders: `transactionSheet`, `summarySheet`,
  `expensesSheet`, `sheetName`) + `app/excel-export.ts` (`saveWorkbook` — dynamic-imports
  `write-excel-file/browser`, maps our `XlsxSheet` to the library's `{ data, sheet, columns,
  stickyRowsCount }`). ONE workbook per result: single → one sheet; multi → Summary + Combined
  + one sheet per account (period-sliced like the CSVs); consolidated → Summary + one sheet per
  currency; + Expenses when present. Columns = `toCsv` columns, typed (Date cells at UTC
  midnight `dd/mm/yyyy`, money `0.00` (10000.00, no thousands separator), blank where CSV is blank; `#` numeric), bold frozen
  header. The Expenses sheet uses `expensesReportRows` (shared with `expensesReportToCsv`).
  A previous report fed back in keeps ONE set of report columns: same-named source columns
  are overwritten in place, Excel-table copies (`Found2`) dropped; `reportIndex` gives the
  positions.
  Test: `npm run test:excel` (pure asserts + a Node `toBuffer()` smoke test). The CSV export,
  re-import and the harness fingerprint are untouched.
- **Test**: `npm run test:multi` — synthetic asserts (dedupe, merge order + stamping) +
  real clients under `statements/interbank/<n>/`. **Each numbered folder = ONE separate
  client; never mix folders.** Runs with `allowAiFallback: false` (deterministic, no API).
  Deferred (named, not built): transfer detection; per-account balance-breaks in the
  combined table; cross-account duplicate warning.

## Expense reconciliation (`expenses.ts`)

Optional: the user uploads an `expenses.csv` (accounting export: Supplier, Description,
Category, Date, Amount, VAT…) with the statements; the app matches each expense to a
statement **debit** and reports found / not-found. `parseExpensesCsv` is a small
quoted-field CSV reader (no CSV *reader* existed — only `toCsv` writes). `matchExpenses`
pools ALL accounts' transactions and matches on a **single strict rule, one-to-one**: for each
expense with amount > 0, an unused debit whose amount matches **to the cent** AND whose description
**contains the supplier name** (fuzzy `nameMatches`, or a developer-maintained alias from `lib/core/supplier-aliases.ts`) AND whose date is **within ±7 days**
(`DEFAULT_WINDOW_DAYS`) — or, for a late-paying supplier listed in `lib/core/supplier-payment-terms.ts`
(eFlow: up to 25 days), up to `maxDaysAfter` days AFTER (never further back; such matches are always TBC);
`pickBest` breaks ties by closest date. **Rounded charges**: an expense with no exact-amount match
gets a SECOND pass that accepts a debit within ±`ROUNDING_TOLERANCE_CENTS` (5) — merchants that round
the charge (receipt 39.98, bank 40.00); same name + date rules, closest amount wins, always TBC with
reason "rounding: bank charged 40.00, receipt 39.98". Two passes so a rounding match never takes a
debit that is another expense's exact match. **Partial receipts**: a THIRD pass, for expenses still not
found, accepts a debit LARGER than the expense (beyond the ±5c band) — the expense tool's
admins lower a receipt's gross to strip personal items (diesel 100.00, 20.00 cigarettes removed → expense
80.00, bank still 100.00). STRICTER rules than the other passes (`partialCandidateOk`), calibrated on a
real client's receipt photos where the loose name + ±7-day rules got 18 of 24 wrong: the supplier's BRAND
word (first non-stopword, apostrophes removed) equal to a bank word or truncated by it (≥4), or an alias;
not an ATM withdrawal; posted 0–3 days AFTER the receipt (late-payment terms kept); unclaimed part ≤ 25%
of the debit (`PARTIAL_MAX_UNCLAIMED_SHARE`). Result: 6/6 genuine kept, wrong 18 → 4 (same merchant the
next day — only reading the receipt's card amount could tell). The CLOSEST DATE wins (then
the smallest difference — the stripped amount is unknown, so a smaller gap proves nothing); always TBC
"partial receipt: bank charged 100.00, expense 80.00 (20.00 not claimed)". Never the other way (an
expense LARGER than the debit) — except via the store-credit pass below. Runs after exact and
rounding, so it never takes another expense's exact or rounding debit. **Store credit**: a FOURTH and
last pass, ONLY for a supplier listed in `lib/core/supplier-store-credit.ts` (developer-maintained;
Screwfix). Such a shop credits a RETURN to the customer's credit account; the next purchase spends it
and the card pays only the difference, so the bank shows LESS than the receipt. An expense still not
found may match a debit SMALLER than it (beyond the ±5c band) when `storeCreditCandidateOk` holds: brand
word or alias in the bank line, not an ATM withdrawal, posted 0–3 days AFTER the receipt (every real
Screwfix match is +1…+3); no cap on the share paid from credit. Closest date wins; always TBC "store
credit: bank charged 13.85, receipt 16.95 (3.10 from store credit)". Being last, it never takes another
expense's exact/rounding/partial debit — real client 1 has exactly that trap (a 16.95 receipt next to the
13.85 debit that is the 13.85 receipt's exact match). A purchase paid entirely from credit has no debit
and stays not found. On the 5 real clients it adds 0 matches today (all nearby Screwfix debits are
already exact matches); it is for future cases. **The name is REQUIRED** on purpose —
an exact-amount debit alone produces coincidental false matches (a €X expense hitting an unrelated €X
transfer / ATM / a different merchant at the same amount); requiring the name removes those (measured:
6 wrong exact matches eliminated on the real case, and it recovered real ones the old rule missed, e.g.
Toolfix). An expense with no name-confirmed debit is left **not found** for the accountant to review.
`nameMatches` is fuzzy on purpose: (a) token-prefix either direction, ≥4 chars, for
truncation/abbreviation ("Screwfix Blanchardstown"→"SCREWFIX"/"SCREW"; "Tool Fix"→"TOOLFIX"); (b) a
word-boundary n-gram on the collapsed form for punctuation ("B&Q"↔"B & Q"→"bq"; word-boundary, not raw
substring, so "EE"∌"coffee"); a `NAME_STOPWORDS` list drops words that collide across merchants (ltd,
service, **station**, **ireland**, insurance, motor…). **Known limit:** a supplier name with a LOCATION
can rarely still collide ("Centra Artane" vs a different merchant "…ARTAN" at the same amount+date) —
place names are structurally indistinguishable from a distinctive brand token (cf. the correct
"Richard J Gough"→"R J GOUGH"), so it's accepted, not special-cased. A match tags the row
`category = EXPENSE_CATEGORY` — the string **"Expenses"**, a marker (the user chose this over the
expense's own category; **"Expenses TBC"** = `EXPENSE_TBC_CATEGORY` when the match is TBC, for quick
filtering), exported as a constant because `route.ts` filters on the same value and two
bare literals would drift — **only when the row has no category yet**: on the PDF path that is every
row (matching runs before categorization); on a re-imported CSV/Excel the user's hand-typed
categories stay (the match is still in the report). It records
where it matched (date · account · bank description · signed day gap · source file+page). Wired in
`route.ts`: expense matching runs
**BEFORE** categorization, and `maybeCategorize`
then **skips rows already tagged with either marker** (`isExpenseMarker`) — so the marker isn't overwritten and no AI is
spent on matched rows. Added to every branch's response as `expenses`; entries carry
`{ tx, account }` so the report names the paying account WITHOUT setting `accountLabel` on
rows (that would add a spurious "Account" column to the per-account CSV). UI: an "+ Add
expenses" button (green "New" badge, dropped after first open; `.info-tip` tooltip) reveals the
CSV uploader; the report table is Supplier · Category · Date ·
Amount · Found · TBC · Days difference · Matched · Bank description · Matched amount (no expense Description; Matched = account/label
first, then date; Matched amount = the matched debit's amount, differs on rounding/partial matches). **Bank description makes a match reviewable without opening the PDF** —
before it the table showed only *that* a match happened, so a coincidental same-amount debit at
another merchant was invisible. `matchedDayGap` is SIGNED (statement date − expense date) from the
private `dayOffset`; `daysBetween` stays ABSOLUTE because `pickBest` needs a distance while the
report needs a direction. The day gap is shown as a **Days difference** column (a "Days" column was
removed 2026-11-30, brought back and renamed by user decision 2026-12-06) placed right BEFORE the
matched account: on screen between TBC and Matched (signed, "+2" / "-3" — the "+" is UI-only, hint on
the header), in the CSV/Excel between TBC reason and Matched account as a plain signed integer (a
NUMBER cell in Excel, the only typed cell of the Expenses sheet). Blank for a not-found expense. In a
previous report fed back in, the old "Days" column counts as Days difference — overwritten in place
and renamed (`LEGACY_REPORT_NAMES`). The on-screen table lets its HEADERS wrap to two lines and uses
10px side padding, so "Days difference" / "Matched amount" stay readable in their narrow columns.
It's `table-layout: fixed`, so long Supplier/Category/Bank-description cells truncate with an
ellipsis (full text on hover-`title`); the matched Source (file + page) is CSV-export-only, not
shown on screen.
**CSV export (`expensesReportToCsv`) reproduces the original expenses.csv verbatim** (all columns
incl. VAT + the link column under its own name) and appends Found · TBC · TBC reason · Days difference · Matched account · Matched date ·
Matched description · Matched amount · Source (TBC = a found match to double-check: bank posted before the receipt,
>3 days after it, several possible debits, a ±5c rounding match, a partial receipt, or a store-credit match — see `tbcReasonsFor`) — account/date stay separate columns in the export (the single
"Matched" cell is UI-only);
nothing in the source is mutated (`Expense.raw`/`Expense.rawHeader` carry the original cells/header
to the client). An optional **"Links"** column (short UI header) appears ON SCREEN only when the
CSV has usable links: `parseExpensesCsv` reads a header containing "link"/"url" (substring) into
`Expense.link`; the cell is a hyperlink with visible text "Link" (URL hidden, new tab), sanitised
by `expenseHref` (http(s)/www only). In the CSV export the link stays as its original column.
Additive — runs only when a CSV is uploaded, never
touches reconciliation/parsers/the fingerprint. **Test**: `npm run test:expenses` (synthetic
parse/match + fuzzy `nameMatches` + name-required asserts, and real case
`statements/expenses-reconciliation/2/` = BOI×3 + Revolut → **72/109 found** (70 at the manual
review — 69 correct + 1 location-word collision (Centra Artane)), and it recovered real matches the old
exact-only rule got wrong). **Each numbered folder under `statements/expenses-reconciliation/` = one
client** (statements + one `expenses.csv`). Calibration finding: exact-amount-alone gave ~72% but with
~6 WRONG coincidental matches (same amount, different merchant/transfer/ATM); requiring the name trades
a slightly lower recall (70/109) for much higher precision — the not-found list stays the deliverable.

## Reconciled CSV / Excel re-import (`csv-import.ts` + `app/import-file.ts`)

Upload a transactions CSV **or Excel workbook** the app EXPORTED earlier to rebuild the
already-reconciled account(s) — no PDF re-parse, no AI — mainly to reconcile them against an
`expenses.csv` after typing categories in a spreadsheet, or to re-view / re-export after editing a
value. **Runs ENTIRELY CLIENT-SIDE** (no server route, no network): the pure core is the inverse
of `toCsv` / `transactionSheet`; the rebuilt accounts feed the same client-safe
`checkReconciliation` / `mergeAccounts` / `matchExpenses` as a normal result.

- **Scope**: the app's OWN export format only (columns Account?/#?/Date/Description/Debit/Credit/
  Balance/Category/Source). Third-party/bank files (needing a column-mapping step) are a future
  feature.
- **Shared core** `parseTransactionRows(rows)`: `Debit`/`Credit` blank→0, `Balance` blank→null,
  `Source` split back into `sourceFile`/`page`, Account/# optional; **order** restored from `#` per
  account (the user may have sorted the file — the running balance is only valid in statement
  order); **grouping** by `Account` value → one account per distinct value (1 account or no column
  → single-statement result; ≥2 → multi-account); **opening/closing DERIVED from the
  running-balance column**, robust to SPORADIC balances (AIB/BOI print it only at checkpoints):
  opening anchored at the FIRST printed balance (walk back over the deltas), closing at the LAST
  (walk forward); no balances at all → opening 0, closing = Σ(credit−debit).
- **CSV** `parseTransactionsCsv(text)`: the quote-aware `parseCsvRows` + `amountToCents` +
  `normalizeDate` from `expenses.ts` (one CSV engine, not two), plus what a spreadsheet's Save As
  does — measured on real Excel 16 output (driven via COM, en-GB; the files are the fixtures in
  `scripts/fixtures/`): a UTF-8 BOM before the first header cell (stripped explicitly — `trim()`
  happened to eat it before), day-first dates `05/01/2025` (also `dd.mm.yyyy` / `dd-mm-yyyy`),
  dropped trailing zeros, CRLF; and a `;` list separator with decimal commas (RO/DE locales) —
  the delimiter is detected on the header line outside quotes (`parseCsvRows(text, delimiter)`),
  and `;` switches the money cells to decimal-comma parsing (`decimalComma`).
- **Paste from Excel** (Ctrl+C on the rows, header included → Ctrl+V anywhere on the page in
  import mode; a paste whose header is an EXPENSES header — Amount + Supplier/Description, no
  Debit/Credit — goes to the expenses slot instead, via `pastedExpensesToCsv`): Excel puts a range on the clipboard as TAB-separated text with its OWN quoting
  (captured via COM `Range.Copy` + `Get-Clipboard -Raw`, fixtures `scripts/fixtures/
  excel-clipboard-*.tsv`): a cell is quoted only when it holds a tab or a newline (inner quotes
  doubled); a cell that merely contains quotes — even a leading one — is emitted raw
  (`say "hi" now`, `"leading quote`). `parseCsvRows` would strip the first's quotes and, on the
  second, swallow the rest of the paste into one field, so a tab delimiter routes to
  `parseTsvRows`: `"` is literal unless it opens a cell that closes with `"`+tab/EOL on the same
  line AND holds a tab, or does not close on the line (a cell spanning lines — distinguished from a
  raw leading quote by the column count: a line already carrying as many tab-separated fields as
  the header is a complete row). Known limit: a cell holding BOTH a tab and a newline on its first
  line reads as a complete row (never seen in bank descriptions). UI (`app/page.tsx`): a
  document-level `paste` listener, active in both input modes but not while loading (in PDF
  mode it accepts ONLY an expenses paste, and only once a PDF is attached — anything else, or an
  expenses paste before any PDF, shows an error and changes nothing); pastes into
  `input`/`textarea`/`[contenteditable]` (label inputs, the category combobox) and non-tabular
  text (no tab, single line) are left to the browser. The text lands in `pastedText`, shown as a
  "Pasted from Excel — N rows" chip (✕ to drop) instead of the file row — one source at a time (a
  paste drops the file, a file drops the paste, Clear drops both); a hint line under the picker
  says how. "Reconcile file" then calls `parseTransactionsCsv(pastedText)`; `PASTED_FILE_NAME`
  ("pasted-transactions.csv") is only the export-name stand-in, never a row's Source.
- **Excel** `parseTransactionsWorkbook(sheets)`: every sheet as TYPED rows from the reader
  (`read-excel-file`, the reading twin of `write-excel-file` — same author, shared `fflate`; loaded
  by dynamic `import("read-excel-file/browser")` in `app/import-file.ts`, with `dateFormat:
  DATE_FORMAT`). Cells → the strings the CSV would hold: Date objects → ISO (UTC parts when the
  reader gave UTC midnight, else local), numbers → `#` / `toFixed(2)` money, a bare Excel serial in
  the Date column → ISO. **Which sheet**: "Combined" when present (the multi-account workbook —
  every row + the Account column; that is where the user edits categories); else the ONE sheet
  with a Date/Debit/Credit header (single-statement workbook, or a CSV saved as .xlsx); else EVERY
  such sheet (Combined deleted) — each account sheet = one account labelled by its Account column
  or its sheet name, never silently dropped. Summary/Expenses have no Debit/Credit → ignored; no
  candidate → `CSV_IMPORT_BAD_FORMAT`. Old binary `.xls` is not offered by the picker.
- **Categories and Source survive the round trip.** The workflow that motivated this: reconcile →
  download → type categories in Excel → realise the expenses reconciliation is needed → re-import.
  Two things used to look "lost": (1) `matchExpenses` overwrote each matched debit's category with
  the "Expenses" marker → now only rows WITHOUT a category get the marker (see the expenses
  section); (2) the import file's own name stood in as the rows' source — the per-account
  breakdown listed "export.csv" as the statement and `transactionSource(t, result.fileName)` put
  it in cell titles/re-exports → `statementsFromSources(rows)` now rebuilds the per-statement
  breakdown (one entry per original PDF: file · tx · period · balance range from that group's
  running balance) for `fileNames`/`perFile` (single result: shown when ≥2 sources), and the
  client result's `imported: true` flag turns `sourceFallback` off — a row without a Source has
  none. Export names strip `.pdf|.csv|.xlsx` (`exportBase`).
- **Reconciliation stays a REAL check, not a rubber stamp**: a clean export passes; a hand-EDITED
  file whose amounts no longer match the balances FAILS, and the existing `findBalanceBreaks`
  pinpoints the offending row.
- **UI**: the input-source segmented toggle — "PDF statements" (default) vs "Reconciled CSV /
  Excel". Import mode = one file input (`IMPORT_ACCEPT`: `.csv,.xlsx`) + the expenses
  uploader (shown on its own once the transactions are in, no "+ Add expenses" button here; an
  expenses paste before the transactions is refused) + a "Reconcile file" button (`handleImportFile` in `app/page.tsx` →
  `readTransactionsFile` → an `ApiResponse`-shaped object → `setResult`). NO changes to the API
  route or the core pipeline — the whole feature is client-side + one pure module.
- **Test**: `npm run test:csv-import` — CSV round-trip fidelity (quoted Source, sporadic balances,
  multi-account split, `#`-reorder, an edited CSV failing, no-Balance-column, expense matching over
  reconstructed accounts, rejecting an `expenses.csv`); the Excel-saved CSV fixture; a
  `;`+decimal-comma CSV; the xlsx round trip through `write-excel-file` → `read-excel-file` in
  Node (single sheet; the full Summary/Combined/per-account/Expenses workbook; the no-Combined
  fallback; sheet-name labels; a no-transactions workbook rejected); the Excel-saved `.xlsx`
  fixture; categories surviving `matchExpenses`; `statementsFromSources`; the real clipboard
  text of an export + the `parseTsvRows` edge fixture (multi-line cell, raw inner quotes, a cell
  with a tab, a raw leading quote, doubled quotes + newline; the probe sheet has no Credit column,
  so as a transactions import it is correctly rejected). To regenerate the fixtures: write a CSV
  with `toCsv`, open it in Excel via COM (`New-Object -ComObject Excel.Application` →
  `Workbooks.Open` → `SaveAs(path, 62)` for CSV UTF-8, `SaveAs(path, 51)` for xlsx;
  `UsedRange.Copy()` + `Get-Clipboard -Raw` for the clipboard text).

## PTSB hybrid descriptions (`ptsb-descriptions.ts`)

PTSB is the one bank where the deterministic parser cannot finish the job on its own.
The cipher recovers every NUMBER (so the statement reconciles with no AI at all), but
the font's poisoned ToUnicode means descriptions decode only as fragments —
"posaleapacard" for "POS SALE APPLE CARD" — and the glyph codes collide, so no
code→letter map can fix it (investigated to a dead end, June 2026). The glyphs RENDER
correctly, so a vision model reads the page exactly as a person would.

- **Where it runs.** In `app/api/extract/route.ts`, like `categorization.ts` — NEVER in
  the pipeline. That is deliberate: the regression harness runs the core, so an AI step
  there would make the 12 PTSB statements non-deterministic and bill every harness run.
  The harness therefore keeps testing the deterministic numbers + partial descriptions.
- **Order matters.** PTSB descriptions → expense matching → categorization. The last
  two both READ description text (`matchExpenses` needs the supplier name,
  `categorizeByRules` matches keywords), so they must see the finished text.
- **The safety rule.** A row is relabelled ONLY when the model's own reading of that
  row's Withdrawn/Paid In agrees TO THE CENT with what the parser already knows. The
  amounts are an identity check, never data; the model is trusted for text and nothing
  else. Both lists are in statement order, walked with one cursor and a small lookahead
  (`MATCH_LOOKAHEAD`) so a spurious or dropped model row can't cascade. Anything that
  doesn't match keeps the parser's partial decode.
- **Provenance, not file names.** In multi-account mode each account's bytes come from
  `MultiAccount.sourceIndex` (the AccountInput it came from). Resolving them by file
  NAME is unsafe — same-named files across accounts are common, and feeding the wrong
  PDF produces wrong descriptions that still reconcile, so nothing flags them.
  `npm run test:multi` asserts every account carries a sourceIndex pointing at its own
  input.
- **Reuse, not re-asking.** A confirmed reading is stored against the row's
  `descriptionKey` (the Details cell's raw glyph codes), so a row the model skipped can
  be recovered without another call — identical codes mean identical printed text. The
  map is kept PER DOCUMENT: the font is subsetted per PDF, so the same codes in another
  file are not guaranteed to print the same text.
- **Fail-soft.** A failed slice, a missing API key or a PDF `pdf-lib` can't split leaves
  the partial descriptions in place and still returns a reconciled statement.
- **One pass for the whole request.** `fillPtsbDescriptions` takes ALL the documents at
  once (several statements of one account, or several PTSB accounts) so every page
  competes for one concurrency budget. Reading them file by file was quick per file and
  still added up: five statements of one client took ~40s that way, ~18s in one pass.
- **Model + cost + the cascade.** This is the only AI step that is always on, so its
  wall time is what decides whether a big statement fits the 60s serverless budget.
  - **One page per call** (`DESCRIBE_PAGES_PER_CHUNK = 1`), **24 in flight**
    (`DESCRIBE_CONCURRENCY`). A page is the smallest slice that still shows the model a
    whole table; small slices parallelize better AND contain a misreading. Slices with
    no transactions on them (covers, the summary page) are never sent.
  - **flash-lite first.** It returns the same descriptions as flash at ~2× the speed,
    for a fraction of the cost.
  - **Poor slices are escalated to flash** — under `DESCRIBE_RETRY_MIN_FILL` (90%) of
    the slice's rows matched. This is NOT a plain retry, because the failure is not
    random: flash-lite occasionally reads a wrapped line as an EXTRA row and from there
    runs one row out of step with the parser, so the rest of the slice matches nothing.
    Measured on a real 3-page block it returned 116 rows for 106 and matched 24 —
    identically on a repeat — while flash returned 106 and matched all of them. A
    multi-page slice is also broken down page by page for the retry.
  - **The retry wave is skipped past `DESCRIBE_RETRY_DEADLINE_MS` (30s)** into the pass:
    partial descriptions on a reconciled statement are the fail-soft outcome, a
    serverless timeout is not.
  - Measured on the 38-page/1394-row worst case: ~29s → **~20s**, fill 1393/1394 (was
    1389, and one bad slice used to cost ~80 rows). The remaining ceiling is the API
    key's throughput — roughly 80 rows/s — so a few thousand rows is the practical limit
    of one request; past that the fix is structural (read descriptions from a SECOND
    request, or raise the route's `maxDuration`), not a bigger concurrency number.
  - The response format is deliberately NOT minimal: dropping the unused `date` field
    was free, but going all the way to positional triples (`[withdrawn, paidIn, text]`)
    was ~26% faster and desynchronised more often — named fields make the model state
    which column an amount came from, which is exactly the mistake this layer must not
    make.
- **Test:** `npm run test:ptsb-descriptions` — pure asserts on the matching rules (no
  PDF, no AI): exact match, spurious extra row, dropped row, one-cent mismatch refused,
  wrong direction refused, empty reading ignored, key reuse, repeated amounts, and that
  numbers/dates/balances are never touched.

---

## Status snapshot (update as it changes)

- **Revolut**: production-ready across RO/EN, EUR/RON, both number/date formats;
  summary-row and savings-section handling; crypto "soft" verdict.
- **AIB / BOI / PTSB**: deterministic parsers exist (see `CLAUDE.md`). All four target
  banks (Revolut, AIB, BOI, PTSB) now parse deterministically; AI + reconciliation is
  the fallback for rare banks / scanned / unsolvable layouts. PTSB is HYBRID: numbers
  deterministic, descriptions read by a route-level vision pass (see section above).
  It is visible in the bank dropdown again (HIDDEN_BANKS is now empty).
- **Multi-account** (one client, several banks): combined table + per-account
  reconciliation shipped; NO transfer detection (out of scope). See section above.
- **Expense reconciliation** (match an `expenses.csv` against statement debits):
  shipped; exact cents + supplier name (fuzzy) + ±5-day match, "Expenses" tag, found/not-found,
  with the matched bank description + signed day gap shown for review. See above.
- **Reconciled CSV / Excel re-import** (re-load an exported transactions CSV or .xlsx → rebuild +
  reconcile client-side → match expenses, keeping typed categories and the rows' Source): shipped;
  own-export format, one file. See section above.
- Next candidates: automatic bank identification; DB/auth (Phasing).
