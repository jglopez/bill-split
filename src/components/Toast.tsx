import { useEffect } from 'react'

// How long a toast stays up before it hides itself.
export const TOAST_TIMEOUT_MS = 4000

interface Props {
  /** The text to show, or null for no toast. */
  message: string | null
  /**
   * Changes each time the toast should show again, even with the same
   * message, so its timer starts over.
   */
  seq: number
  /** Called when the toast times out or is dismissed. */
  onDone: () => void
}

/**
 * A short message near the bottom of the screen that hides itself. For
 * feedback that needs no answer, such as a link that held the bill already
 * open.
 *
 * The status region is always rendered, even with no message, because
 * screen readers (VoiceOver on iOS among them) announce changes to a live
 * region more reliably than a live region that appears with its text.
 */
export function Toast({ message, seq, onDone }: Props) {
  useEffect(() => {
    if (message === null) return
    const timer = setTimeout(onDone, TOAST_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [message, seq, onDone])

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      {message !== null && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg bg-inverse/90 px-4 py-2 text-sm text-on-inverse shadow-lg">
          <span>{message}</span>
          <button
            onClick={onDone}
            aria-label="Dismiss"
            className="min-h-[44px] min-w-[44px] -my-2 -mr-3 font-medium text-on-inverse-muted hover:text-on-inverse focus:outline-none focus:ring-2 focus:ring-on-inverse rounded"
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}
