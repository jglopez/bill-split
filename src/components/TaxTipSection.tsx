import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { AdditionalFee, FeesBase, TipDiscountBase, TipFeeBase } from '../types'
import {
  getAmountEquivalent,
  getTotalFeeBase,
  isDiscountAmount,
  isValidAmount,
  parseAmount,
  splitAmountInput,
} from '../utils/calculate'
import { formatAmount } from '../utils/format'
import { NAME_MAX_LENGTH } from '../constants'
import ChevronIcon from './icons/chevron.svg?react'

interface Props {
  tax: string
  tip: string
  tipBase: FeesBase
  tipDiscountBase: TipDiscountBase
  tipFeeBase: TipFeeBase
  additionalFees: AdditionalFee[]
  totalSubtotal: number
  // Subtotal net of pre-tax fees/discounts; used for a post-tax fee's own
  // amount so it matches its real calculated amount.
  adjustedTotalSubtotal: number
  // The resolved base tip's own amount is sized against (post tipBase/
  // tipDiscountBase/tipFeeBase); used for the tip's dollar amount.
  tipAmountBase: number
  // What a percentage tax is sized against; used to show a dollar tax's rate.
  taxAmountBase: number
  totalTax: number
  onSetTax: (v: string) => void
  onSetTip: (v: string) => void
  onSetTipBase: (b: FeesBase) => void
  onSetTipDiscountBase: (b: TipDiscountBase) => void
  onSetTipFeeBase: (b: TipFeeBase) => void
  // Adds a blank fee (or discount) and returns its id.
  onAddFee: (discount?: boolean) => string
  onUpdateFee: (fee: AdditionalFee) => void
  onRemoveFee: (id: string) => void
}

/**
 * Tax, tip, and any fees or discounts, as one list that reads like the
 * receipt: each line shows its name, how it's figured, and its dollar amount.
 * Tapping a line opens its editor in place. Only one line is open at a time,
 * so a bill with many fees stays short.
 *
 * Tax is always calculated on the taxable item subtotal, adjusted by pre-tax
 * fees and discounts. Tip and fees can each be figured before or after tax.
 *
 * A discount is a fee with a negative amount: same proportional math, it just
 * reduces each person's share. The editor shows the amount without its sign
 * and sets the sign from the Fee/Discount switch.
 *
 * Amounts accept a dollar amount ("15.00") or a percentage ("18%"). The unit
 * is set by a $/% switch beside the input, which uses inputMode="decimal" for
 * a numeric keypad on phones. Typing "%" in the input also flips the unit.
 */
export function TaxTipSection({
  tax,
  tip,
  tipBase,
  tipDiscountBase,
  tipFeeBase,
  additionalFees,
  totalSubtotal,
  adjustedTotalSubtotal,
  tipAmountBase,
  taxAmountBase,
  totalTax,
  onSetTax,
  onSetTip,
  onSetTipBase,
  onSetTipDiscountBase,
  onSetTipFeeBase,
  onAddFee,
  onUpdateFee,
  onRemoveFee,
}: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  // Set when a line was just added, so its editor focuses its first field.
  const [focusId, setFocusId] = useState<string | null>(null)

  // Only a genuinely negative/positive parsed amount counts: a blank fee row
  // would otherwise reveal the tip's fee option before anything is entered.
  const hasPreTaxDiscount = additionalFees.some(
    f => f.base === 'pre-tax' && parseAmount(f.amount, totalSubtotal) < 0,
  )
  const hasPreTaxSurcharge = additionalFees.some(
    f => f.base === 'pre-tax' && parseAmount(f.amount, totalSubtotal) > 0,
  )

  function closeLine(id: string) {
    // Closing a fee nobody filled in drops it, so an abandoned "+ Add fee"
    // doesn't leave an empty line behind.
    const fee = additionalFees.find(f => f.id === id)
    if (fee && isBlankFee(fee)) onRemoveFee(fee.id)
    setOpenId(null)
  }

  function toggle(id: string) {
    setFocusId(null)
    if (openId) closeLine(openId)
    if (openId !== id) setOpenId(id)
  }

  function add(discount: boolean) {
    if (openId) closeLine(openId)
    const id = onAddFee(discount)
    setOpenId(id)
    setFocusId(id)
  }

  const tipIsPercent = splitAmountInput(tip).isPercent
  const tipRules = [
    tipIsPercent ? (tipBase === 'post-tax' ? 'after tax' : 'before tax') : null,
    hasPreTaxDiscount ? (tipDiscountBase === 'post-discount' ? 'after discounts' : 'before discounts') : null,
    hasPreTaxSurcharge ? (tipFeeBase === 'post-fee' ? 'after fees' : 'before fees') : null,
  ].filter(Boolean).join(', ')

  return (
    <div className="mb-4 sm:max-w-md">
      <ul aria-label="Tax, tip, and fees" className="rounded-lg border border-line bg-surface text-sm overflow-hidden">
        <Line
          id="tax"
          title="Tax"
          detail={describeRate(tax, taxAmountBase)}
          amount={tax.trim() ? totalTax : null}
          invalid={!isValidAmount(tax)}
          open={openId === 'tax'}
          onToggle={() => toggle('tax')}
        >
          <OptionRow label="Amount">
            <AmountInput value={tax} onChange={onSetTax} label="Tax amount" base={taxAmountBase} />
          </OptionRow>
        </Line>

        <Line
          id="tip"
          title="Tip"
          detail={[describeRate(tip, tipAmountBase), tipRules].filter(Boolean).join(' · ')}
          amount={tip.trim() ? parseAmount(tip, tipAmountBase) : null}
          invalid={!isValidAmount(tip)}
          open={openId === 'tip'}
          onToggle={() => toggle('tip')}
        >
          <OptionRow label="Amount">
            <AmountInput value={tip} onChange={onSetTip} label="Tip amount" base={tipAmountBase} />
          </OptionRow>
          <p className="text-xs text-ink-muted pt-1">Figure the tip on the bill…</p>
          <OptionRow label="Tax" hint={tipIsPercent ? undefined : 'Only for a % tip.'}>
            <Segmented
              label="Tip before or after tax"
              value={tipBase}
              onChange={onSetTipBase}
              disabled={!tipIsPercent}
              options={[['pre-tax', 'Before tax'], ['post-tax', 'After tax']]}
            />
          </OptionRow>
          {hasPreTaxDiscount && (
            <OptionRow label="Discounts" hint="Before: a coupon doesn’t lower the tip.">
              <Segmented
                label="Tip before or after discounts"
                value={tipDiscountBase}
                onChange={onSetTipDiscountBase}
                options={[['pre-discount', 'Before'], ['post-discount', 'After']]}
              />
            </OptionRow>
          )}
          {hasPreTaxSurcharge && (
            <OptionRow label="Fees" hint="Before: a surcharge doesn’t raise the tip.">
              <Segmented
                label="Tip before or after fees"
                value={tipFeeBase}
                onChange={onSetTipFeeBase}
                options={[['pre-fee', 'Before'], ['post-fee', 'After']]}
              />
            </OptionRow>
          )}
        </Line>

        {additionalFees.map(fee => {
          const isDiscount = isDiscountAmount(fee.amount)
          // A pre-tax fee is sized against the raw subtotal (fees don't
          // cascade off each other); a post-tax fee nets out any pre-tax
          // discount/surcharge, matching calculateBreakdown.
          const base = getTotalFeeBase(
            fee.base,
            fee.base === 'pre-tax' ? totalSubtotal : adjustedTotalSubtotal,
            totalTax,
          )
          const unsigned = stripSign(fee.amount)
          return (
            <Line
              key={fee.id}
              id={fee.id}
              title={fee.name || <span className="text-ink-muted">{isDiscount ? 'Discount' : 'Fee'}</span>}
              titleText={fee.name || (isDiscount ? 'Discount' : 'Fee')}
              discount={isDiscount}
              detail={[describeRate(unsigned, base), fee.base === 'pre-tax' ? 'before tax' : 'after tax'].filter(Boolean).join(' · ')}
              amount={unsigned ? parseAmount(fee.amount, base) : null}
              invalid={!isValidAmount(unsigned)}
              open={openId === fee.id}
              onToggle={() => toggle(fee.id)}
            >
              <FeeEditor
                fee={fee}
                base={base}
                autoFocus={focusId === fee.id}
                onChange={onUpdateFee}
                onRemove={() => {
                  onRemoveFee(fee.id)
                  setOpenId(null)
                }}
              />
            </Line>
          )
        })}
      </ul>

      <div className="flex gap-4 mt-1">
        <button
          type="button"
          onClick={() => add(false)}
          className="text-sm text-accent-ink hover:text-accent-ink-strong focus:outline-none focus-visible:underline underline-offset-2 min-h-11 px-1"
        >
          + Add fee
        </button>
        <button
          type="button"
          onClick={() => add(true)}
          className="text-sm text-accent-ink hover:text-accent-ink-strong focus:outline-none focus-visible:underline underline-offset-2 min-h-11 px-1"
        >
          + Add discount
        </button>
      </div>
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** A fee with no name and no amount (a lone sign counts as no amount). */
function isBlankFee(fee: AdditionalFee): boolean {
  return fee.name.trim() === '' && stripSign(fee.amount) === ''
}

/** The amount without a leading minus sign. Keeps a trailing "%". */
function stripSign(amount: string): string {
  return amount.trim().replace(/^-\s*/, '')
}

/**
 * How an amount was entered, for a line's detail: "8.875%", or a dollar
 * amount with the rate it works out to against `base`, such as
 * "$10.00 (~18.7%)". The line already shows a percentage's dollar amount.
 */
function describeRate(value: string, base: number): string {
  const trimmed = value.trim()
  if (!trimmed || !isValidAmount(trimmed)) return ''
  const { isPercent, numeric } = splitAmountInput(trimmed)
  if (!numeric) return ''
  if (isPercent) return `${numeric}%`
  const rate = getAmountEquivalent(trimmed, base)
  return `$${formatAmount(Number(numeric))}${rate ? ` (${rate})` : ''}`
}

function formatSigned(n: number): string {
  return `${n < 0 ? '−' : ''}$${formatAmount(Math.abs(n))}`
}

// ─── Line ─────────────────────────────────────────────────────────────────────

/**
 * One line of the list. Closed, it's a button that summarizes the line; open,
 * its editor shows below it.
 */
function Line({
  id,
  title,
  titleText,
  detail,
  amount,
  invalid,
  discount = false,
  open,
  onToggle,
  children,
}: {
  id: string
  title: ReactNode
  // Plain-text title, for the button's accessible name when title is markup.
  titleText?: string
  detail: string
  // Null while nothing is entered.
  amount: number | null
  invalid: boolean
  discount?: boolean
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const panelId = `line-${id}`
  const tone = discount ? 'text-success-ink' : 'text-ink'
  const amountText = invalid ? null : amount === null ? '—' : formatSigned(amount)
  const name = titleText ?? (typeof title === 'string' ? title : '')

  return (
    <li className="border-b border-line-faint last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${name}${amountText && amountText !== '—' ? `, ${amountText}` : ''}${detail ? `, ${detail}` : ''}${invalid ? ', invalid amount' : ''}`}
        onClick={onToggle}
        className="flex w-full min-h-11 items-center gap-2 text-left px-3 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex-1 min-w-0">
          <span className={`block truncate ${tone}`}>{title}</span>
          {invalid ? (
            <span className="block text-xs text-danger-ink">Invalid amount</span>
          ) : (
            detail && <span className="block text-xs text-ink-muted">{detail}</span>
          )}
        </span>
        {amountText && (
          <span className={`flex-shrink-0 tabular-nums ${amount === null ? 'text-ink-ghost' : tone}`}>{amountText}</span>
        )}
        <ChevronIcon
          className={`w-3 h-2 flex-shrink-0 text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id={panelId} className="px-3 pb-2 bg-page border-t border-line-faint">
          {children}
        </div>
      )}
    </li>
  )
}

// ─── Fee editor ───────────────────────────────────────────────────────────────

function FeeEditor({
  fee,
  base,
  autoFocus,
  onChange,
  onRemove,
}: {
  fee: AdditionalFee
  // What a percentage amount is sized against.
  base: number
  autoFocus: boolean
  onChange: (fee: AdditionalFee) => void
  onRemove: () => void
}) {
  const isDiscount = isDiscountAmount(fee.amount)
  const kind = isDiscount ? 'discount' : 'fee'
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus()
  }, [autoFocus])

  function setDiscount(discount: boolean) {
    const unsigned = stripSign(fee.amount)
    onChange({ ...fee, amount: discount ? '-' + unsigned : unsigned })
  }

  return (
    <>
      <div className="flex items-center gap-2 pt-2">
        <input
          ref={nameRef}
          type="text"
          value={fee.name}
          onChange={e => onChange({ ...fee, name: e.target.value })}
          placeholder={isDiscount ? 'Discount name' : 'Fee name'}
          aria-label={isDiscount ? 'Discount name' : 'Fee name'}
          maxLength={NAME_MAX_LENGTH}
          className="flex-1 min-w-0 border-b border-dashed border-line-strong focus:border-line-focus focus:outline-none bg-transparent py-0.5 text-ink placeholder-ink-ghost"
        />
        <AmountInput
          value={fee.amount}
          onChange={amount => onChange({ ...fee, amount })}
          label={`${fee.name || kind} amount`}
          base={base}
          signed
        />
      </div>
      <OptionRow label="Type">
        <Segmented
          label="Fee or discount"
          value={isDiscount ? 'discount' : 'fee'}
          onChange={v => setDiscount(v === 'discount')}
          options={[['fee', 'Fee'], ['discount', 'Discount']]}
        />
      </OptionRow>
      <OptionRow
        label="Apply"
        hint={fee.base === 'pre-tax' ? 'Before tax: changes what tax is charged on.' : 'After tax: added on top, tax unchanged.'}
      >
        <Segmented
          label="Before or after tax"
          value={fee.base}
          onChange={base => onChange({ ...fee, base })}
          options={[['pre-tax', 'Before tax'], ['post-tax', 'After tax']]}
        />
      </OptionRow>
      <button
        type="button"
        onClick={onRemove}
        className="text-xs text-danger-ink hover:underline focus:outline-none focus-visible:underline min-h-9"
      >
        Remove {kind}
      </button>
    </>
  )
}

// ─── Reusable sub-components ──────────────────────────────────────────────────

function OptionRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-ink-mid">{label}</span>
        {children}
      </div>
      {hint && <p className="text-xs text-ink-muted mt-0.5">{hint}</p>}
    </div>
  )
}

/** A row of mutually exclusive choices, as radio buttons styled as one pill. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (v: T) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={`inline-flex flex-shrink-0 rounded-md border border-line-strong overflow-hidden text-xs ${disabled ? 'opacity-50' : ''}`}
    >
      {options.map(([v, text]) => (
        <label
          key={v}
          className={`flex items-center px-2.5 min-h-8 select-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring ${
            disabled ? 'cursor-not-allowed' : 'cursor-pointer'
          } ${value === v ? 'bg-accent-soft text-accent-ink font-medium' : 'text-ink-muted hover:text-ink-mid'}`}
        >
          <input
            type="radio"
            name={name}
            value={v}
            checked={value === v}
            disabled={disabled}
            onChange={() => onChange(v)}
            className="sr-only"
          />
          {text}
        </label>
      ))}
    </div>
  )
}

/**
 * An amount input with a $/% switch. A trailing "%" in the stored value means
 * percent. With `signed`, the stored value may carry a leading "-" (a
 * discount): the input shows the amount without it and keeps it on edits.
 */
function AmountInput({
  value,
  onChange,
  label,
  base,
  signed = false,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  // What a percentage is sized against. Shows the live equivalent in the
  // other unit ($ for a %, % for a $) beside the input.
  base: number
  signed?: boolean
}) {
  const { isPercent, numeric } = splitAmountInput(value)
  const sign = signed && numeric.trim().startsWith('-') ? '-' : ''
  const shown = signed ? stripSign(numeric) : numeric
  const invalid = shown !== '' && !isValidAmount(shown)
  const equivalent = invalid ? null : getAmountEquivalent(shown + (isPercent ? '%' : ''), base)

  function handleInputChange(raw: string) {
    // "%" typed directly flips percent mode, like the switch.
    const { isPercent: rawIsPercent, numeric } = splitAmountInput(raw)
    const percent = rawIsPercent ? !isPercent : isPercent
    // A "-" typed into a signed amount flips it between fee and discount.
    let nextSign = sign
    let rawNumeric = numeric
    if (signed && rawNumeric.trim().startsWith('-')) {
      nextSign = sign ? '' : '-'
      rawNumeric = stripSign(rawNumeric)
    }
    onChange(nextSign + rawNumeric + (percent ? '%' : ''))
  }

  return (
    <span className="inline-flex items-center gap-1 flex-shrink-0">
      {equivalent && (
        <span className="text-xs text-ink-muted tabular-nums">{equivalent}</span>
      )}
      <input
        type="text"
        inputMode="decimal"
        value={shown}
        onChange={e => handleInputChange(e.target.value)}
        placeholder="0"
        aria-label={label}
        aria-invalid={invalid}
        className={`w-20 text-right border-b border-dashed focus:outline-none bg-transparent py-0.5 tabular-nums placeholder-ink-ghost ${
          invalid ? 'border-danger-line-strong text-danger-ink' : 'border-line-strong focus:border-line-focus text-ink'
        }`}
      />
      <Segmented
        label={`${label} unit`}
        value={isPercent ? '%' : '$'}
        onChange={u => onChange(sign + shown + (u === '%' ? '%' : ''))}
        options={[['$', '$'], ['%', '%']]}
      />
    </span>
  )
}
