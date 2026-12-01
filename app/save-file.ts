/**
 * Hand a file (the CSV and Excel exports) to the user — ONE place for every export button:
 * the transaction tables, the expenses report, the Excel workbook. Two modes:
 *
 * - **Download (default)** — the classic hidden `<a download>` click. The file goes to the
 *   browser's download folder AND shows in its Downloads panel, so the user can open it
 *   straight away ("Open file"). With the browser set to "Ask where to save each file",
 *   the browser itself shows a Save As dialog and the file still lands in Downloads.
 * - **Save as…** (`saveAs = true`, the ▾ menu next to each download button) — where the
 *   browser has the File System Access API (Chrome/Edge desktop), a native Save As dialog
 *   so the user picks the folder and name. The dialog is keyed by `id`, so the browser
 *   reopens it in the LAST folder chosen for our exports. Trade-off, and the reason it is
 *   NOT the default: a file written this way is not a browser download, so it never shows
 *   in the Downloads panel.
 *
 * In Save as mode the picker is opened FIRST and the bytes are produced AFTER the user has
 * picked: the dialog must open inside the click's user activation (a few seconds), and
 * building a big Excel workbook must never eat into that window. Cancel saves nothing and
 * is not an error; a refusing API (blocked context, lost activation) falls back to the
 * download, so an export never silently fails.
 *
 * Browser-only code — it lives in `app/`, not in the framework-agnostic `lib/core/`.
 */

import type { StatementData } from "@/lib/core/types"
import { toCsv } from "@/lib/core/verification"

/** Minimal typing of `window.showSaveFilePicker` — TypeScript's DOM lib has no
 * File System Access API types, and we only use this slice of it. */
type SaveFilePicker = (options: {
  suggestedName?: string
  id?: string
  startIn?: "downloads" | "documents" | "desktop"
  types?: { description?: string; accept: Record<string, string[]> }[]
}) => Promise<{
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>
}>

export type FileKind = "csv" | "xlsx"

/** What the Save As dialog offers per kind (its file-type filter) and the blob's MIME. */
const KINDS: Record<FileKind, { description: string; mime: string; extension: string }> = {
  csv: { description: "CSV", mime: "text/csv;charset=utf-8;", extension: ".csv" },
  xlsx: {
    description: "Excel workbook",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: ".xlsx",
  },
}

function savePicker(): SaveFilePicker | undefined {
  if (typeof window === "undefined") return undefined
  const picker = (window as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  return typeof picker === "function" ? picker.bind(window) : undefined
}

/** Whether this browser can offer "Save as…" (the File System Access API). */
export function canSaveAs(): boolean {
  return savePicker() !== undefined
}

/** Save the file `produce()` yields as `fileName` — a plain download by default; with
 * `saveAs`, a Save As dialog where available (`produce` then runs only once the user has
 * confirmed it), falling back to the download. */
export async function saveFile(
  fileName: string,
  kind: FileKind,
  produce: () => Blob | Promise<Blob>,
  saveAs = false,
): Promise<void> {
  const { description, mime, extension } = KINDS[kind]
  const picker = saveAs ? savePicker() : undefined

  if (picker) {
    try {
      // Must run inside the click's user activation: callers invoke this straight from
      // onClick and this is the first await, so the dialog opens within the gesture.
      const handle = await picker({
        suggestedName: fileName,
        id: "statement-exports",
        startIn: "downloads",
        types: [{ description, accept: { [mime.split(";")[0]]: [extension] } }],
      })
      const writable = await handle.createWritable()
      await writable.write(await produce())
      await writable.close()
      return
    } catch (err) {
      // The user closed the dialog — nothing to save, nothing to report.
      if (err instanceof Error && err.name === "AbortError") return
      // Anything else (SecurityError / NotAllowedError…): fall through to the download.
    }
  }

  const url = URL.createObjectURL(await produce())
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  a.click()
  // Revoke on the next tick: revoking synchronously can, in some browsers, cancel the
  // download before it has started reading the blob.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** Save `text` as a CSV file. */
export function saveTextFile(text: string, fileName: string, saveAs = false): Promise<void> {
  return saveFile(fileName, "csv", () => new Blob([text], { type: KINDS.csv.mime }), saveAs)
}

/** Save a statement as CSV. The UI export always includes the "#" (statement-order)
 * column so the order can be restored after editing the file. */
export function saveCsv(
  data: StatementData,
  fileName: string,
  defaultSource?: string,
  saveAs = false,
): Promise<void> {
  return saveTextFile(statementCsv(data, defaultSource), fileName, saveAs)
}

/** The statement CSV the UI exports — shared by the download and "Copy to clipboard". */
export function statementCsv(data: StatementData, defaultSource?: string): string {
  return toCsv(data, { defaultSource, rowNumbers: true })
}
