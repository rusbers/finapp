"use client"

import { useEffect, useRef, useState } from "react"
import { strings as s } from "@/lib/strings"
import { copyTable, csvToHtmlTable, csvToTsv } from "./clipboard"

/**
 * "Copy to clipboard" button — the PRIMARY way out of a table (the user pastes into their
 * own reconciliation workbook; the downloads are the quieter links after it). `getCsv`
 * returns the SAME CSV the download writes (the Financial period's rows, never narrowed by
 * the column filters); it runs only on click, and the table goes to the clipboard as
 * tab-separated text plus an HTML table (see `copyTable`), so it pastes into Excel one value
 * per cell with amounts shown as 10000.00. The label briefly confirms.
 *
 * Constant width: all three labels are ALWAYS rendered, stacked in one grid cell (see
 * `.copy-button` in globals.css); only the current one is visible, the others are
 * `visibility: hidden` — invisible and not announced by screen readers, but still taking up
 * space. So the button is as wide as its longest label and doesn't shrink to "Copied ✓"
 * and grow back. No hard-coded width — it follows the font and any future copy.
 */
export function CopyButton({ getCsv }: { getCsv: () => string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const onClick = async () => {
    const csv = getCsv()
    const ok = await copyTable(csvToTsv(csv), csvToHtmlTable(csv))
    setStatus(ok ? "copied" : "failed")
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus("idle"), 1500)
  }

  const labels = [
    ["idle", s.copyToClipboard],
    ["copied", s.copied],
    ["failed", s.copyFailed],
  ] as const

  return (
    <button type="button" className="copy-button" onClick={() => void onClick()}>
      {labels.map(([key, text]) => (
        <span key={key} className={status === key ? undefined : "copy-button-ghost"}>
          {text}
        </span>
      ))}
    </button>
  )
}
