import type { BillState, Participant, PayerMode } from '../types'
import { isValidPrice, parsePaidAmount } from '../utils/calculate'
import type { BillBreakdown } from '../utils/calculate'
import { formatMoney } from '../utils/format'

interface Props {
  participants: Participant[]
  state: BillState
  breakdown: BillBreakdown
  onSetPayerMode: (mode: PayerMode) => void
  onSetSinglePayer: (id: string) => void
  onSetAmountPaid: (participantId: string, value: string) => void
}

/**
 * "Who paid?" section.
 *
 * Single payer mode: one person fronted the entire bill. Rendered as a simple
 * dropdown; amount inputs are hidden.
 *
 * Multiple payers mode: each participant can have an amount they paid entered
 * independently. A soft warning appears when the total paid doesn't match the
 * grand total — this isn't blocked because partial knowledge (e.g. cash vs card)
 * is still useful for splitting.
 */
export function PayerSection({
  participants,
  state,
  breakdown,
  onSetPayerMode,
  onSetSinglePayer,
  onSetAmountPaid,
}: Props) {
  if (participants.length === 0) return null

  const { payerMode, singlePayerId, amountPaid } = state
  const grandTotal = breakdown.totalGrandTotal

  // Soft warning for multiple payer mode when amounts don't add up
  const totalPaid =
    payerMode === 'multiple'
      ? participants.reduce((sum, p) => sum + parsePaidAmount(amountPaid[p.id]), 0)
      : grandTotal

  const mismatch =
    payerMode === 'multiple' && grandTotal > 0 && Math.abs(totalPaid - grandTotal) > 0.01

  return (
    <div className="mt-6">
      <h2 className="text-sm font-semibold text-ink-muted uppercase tracking-wide mb-2">
        Who paid?
      </h2>

      {/* Mode toggle */}
      <div className="flex gap-4 mb-3 text-sm">
        {(['single', 'multiple'] as PayerMode[]).map(mode => (
          <label key={mode} className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="payerMode"
              value={mode}
              checked={payerMode === mode}
              onChange={() => onSetPayerMode(mode)}
              className="text-accent-ink focus:ring-ring"
            />
            <span className="text-ink-soft capitalize">
              {mode === 'single' ? 'One person' : 'Multiple people'}
            </span>
          </label>
        ))}
      </div>

      {payerMode === 'single' ? (
        /* Single payer dropdown */
        <select
          value={singlePayerId}
          onChange={e => onSetSinglePayer(e.target.value)}
          aria-label="Who paid the bill"
          className="max-w-full border border-line-strong rounded px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent min-h-[44px]"
        >
          {participants.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      ) : (
        /* Multiple payer inputs — one per participant */
        <div className="space-y-2">
          {participants.map(p => {
            const val = amountPaid[p.id] ?? ''
            const invalid = val !== '' && !isValidPrice(val)
            return (
              <div key={p.id} className="flex items-center gap-3 text-sm">
                <span className="w-32 text-ink-soft truncate">{p.name}</span>
                <span className="text-ink-muted">$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={val}
                  onChange={e => onSetAmountPaid(p.id, e.target.value)}
                  placeholder="0.00"
                  aria-label={`Amount paid by ${p.name}`}
                  aria-invalid={invalid}
                  className={`w-24 border-b border-dashed focus:outline-none bg-transparent py-0.5 tabular-nums placeholder-ink-ghost ${
                    invalid
                      ? 'border-danger-line-strong text-danger-ink'
                      : 'border-line-strong focus:border-line-focus text-ink'
                  }`}
                />
                {invalid && (
                  <span role="alert" className="text-xs text-danger-ink">Invalid amount</span>
                )}
              </div>
            )
          })}

          {mismatch && (
            <p role="status" className="text-xs text-warning-ink mt-1">
              Total paid ({formatMoney(totalPaid)}) doesn't match the grand total ({formatMoney(grandTotal)}).
              Settlement will reflect the difference.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

