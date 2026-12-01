"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { strings as s } from "@/lib/strings"
import { canSaveAs } from "./save-file"

/**
 * An export button with a ▾ beside it. The button itself does a plain DOWNLOAD (the file
 * shows in the browser's Downloads panel, ready to open); the ▾ opens a one-item menu,
 * "Save as…", for a native Save As dialog where the user picks the folder (see
 * `saveFile` in `save-file.ts` for why that isn't the default).
 *
 * `onSave(saveAs)` must call `saveFile` (directly or via saveCsv/saveWorkbook) synchronously
 * from the click — the Save As dialog only opens inside the click's user activation.
 * The ▾ is shown only where the browser can do Save As (Chrome/Edge desktop); it is
 * read through useSyncExternalStore so the server render and hydration agree.
 */
export function DownloadButton({
  label,
  onSave,
}: {
  label: string
  onSave: (saveAs: boolean) => void
}) {
  // Server render: false; client: the real check. React reconciles the two without a
  // hydration mismatch (the API never changes, so there is nothing to subscribe to).
  const supported = useSyncExternalStore(noSubscribe, canSaveAs, () => false)
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <span className="download-split" ref={wrap}>
      <button type="button" className="link-button" onClick={() => onSave(false)}>
        {label}
      </button>
      {supported && (
        <>
          <button
            type="button"
            className="download-chevron"
            aria-label={s.saveOptions}
            title={s.saveOptions}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            ▾
          </button>
          {open && (
            <div className="download-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                title={s.saveAsHint}
                onClick={() => {
                  setOpen(false)
                  onSave(true)
                }}
              >
                {s.saveAs}
              </button>
            </div>
          )}
        </>
      )}
    </span>
  )
}

const noSubscribe = () => () => {}
