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
import { useIsMobile } from '../hooks/useIsMobile'
import { BILL_COLUMN, billTableMinWidth } from './billColumns'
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
  // Sizes the wide table like the items table, so their columns line up.
  participantCount: number
  onSetTax: (v: string) => void
  onSetTip: (v: string) => void
  onSetTipBase: (b: FeesBase) => void
  onSetTipDiscountBase: (b: TipDiscountBase) => void
  onSetTipFeeBase: (b: TipFeeBase) => void
  // Adds a blank fee and returns its id.
  onAddFee: () => string
  onUpdateFee: (fee: AdditionalFee) => void
  onRemoveFee: (id: string) => void
}

/**
 * Tax, tip, and any fees or discounts.
 *
 * On phones it's one list that reads like the receipt: each line shows its
 * name, how it's figured, and its dollar amount. Tapping a line opens its
 * editor in place. Only one line is open at a time, so a bill with many fees
 * stays short. Wide screens have room for every option at once, so they get a
 * table with one row per line and no editors to open.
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
  participantCount,
  onSetTax,
  onSetTip,
  onSetTipBase,
  onSetTipDiscountBase,
  onSetTipFeeBase,
  onAddFee,
  onUpdateFee,
  onRemoveFee,
}: Props) {
  const isMobile = useIsMobile()
  const [openId, setOpenId] = useState<string | null>(null)
  // Set when a line was just added, so its editor focuses its first field.
  const [focusId, setFocusId] = useState<string | null>(null)

  // A blank fee saved by an earlier visit (say, added and then left before the
  // page closed) is dropped when the section first shows. Later ones are
  // dropped when they're left: when their editor closes on a phone, or when
  // focus leaves their row on a wide screen.
  const dropBlankOnMount = useRef({ fees: additionalFees, remove: onRemoveFee })
  useEffect(() => {
    const { fees, remove } = dropBlankOnMount.current
    for (const fee of fees) if (isBlankFee(fee)) remove(fee.id)
  }, [])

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

  function add() {
    if (openId) closeLine(openId)
    const id = onAddFee()
    setOpenId(id)
    setFocusId(id)
  }

  // A pre-tax fee is sized against the raw subtotal (fees don't cascade off
  // each other); a post-tax fee nets out any pre-tax discount/surcharge,
  // matching calculateBreakdown.
  const feeBase = (fee: AdditionalFee) =>
    getTotalFeeBase(fee.base, fee.base === 'pre-tax' ? totalSubtotal : adjustedTotalSubtotal, totalTax)

  const tipIsPercent = splitAmountInput(tip).isPercent
  const tipRules = [
    tipIsPercent ? (tipBase === 'post-tax' ? 'after tax' : 'before tax') : null,
    hasPreTaxDiscount ? (tipDiscountBase === 'post-discount' ? 'after discounts' : 'before discounts') : null,
    hasPreTaxSurcharge ? (tipFeeBase === 'post-fee' ? 'after fees' : 'before fees') : null,
  ].filter(Boolean).join(', ')

  if (!isMobile) {
    return (
      <WideTable
        tax={tax}
        tip={tip}
        tipBase={tipBase}
        tipDiscountBase={tipDiscountBase}
        tipFeeBase={tipFeeBase}
        additionalFees={additionalFees}
        taxAmountBase={taxAmountBase}
        tipAmountBase={tipAmountBase}
        participantCount={participantCount}
        feeBase={feeBase}
        showTipDiscount={hasPreTaxDiscount}
        showTipFee={hasPreTaxSurcharge}
        onSetTax={onSetTax}
        onSetTip={onSetTip}
        onSetTipBase={onSetTipBase}
        onSetTipDiscountBase={onSetTipDiscountBase}
        onSetTipFeeBase={onSetTipFeeBase}
        onAdd={() => {
          const id = onAddFee()
          setFocusId(id)
        }}
        focusId={focusId}
        onUpdateFee={onUpdateFee}
        onRemoveFee={onRemoveFee}
      />
    )
  }

  return (
    <div className="mb-4">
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
          const base = feeBase(fee)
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

      <AddButton onClick={add} />
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * A fee with no name and no amount. Whitespace counts as blank, and so does a
 * lone sign or "%" with no number.
 */
function isBlankFee(fee: AdditionalFee): boolean {
  return fee.name.trim() === '' && splitAmountInput(stripSign(fee.amount)).numeric.trim() === ''
}

/** The fee turned into a discount (a negative amount) or back. */
function withKind(fee: AdditionalFee, discount: boolean): AdditionalFee {
  const unsigned = stripSign(fee.amount)
  return { ...fee, amount: discount ? '-' + unsigned : unsigned }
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
          onChange={v => onChange(withKind(fee, v === 'discount'))}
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
  showEquivalent = true,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  // What a percentage is sized against. Shows the live equivalent in the
  // other unit ($ for a %, % for a $) beside the input.
  base: number
  signed?: boolean
  // Off where the equivalent has a place of its own, as in the wide table.
  showEquivalent?: boolean
}) {
  const { isPercent, numeric } = splitAmountInput(value)
  const sign = signed && numeric.trim().startsWith('-') ? '-' : ''
  const shown = signed ? stripSign(numeric) : numeric
  const invalid = shown !== '' && !isValidAmount(shown)
  const equivalent = invalid || !showEquivalent ? null : getAmountEquivalent(shown + (isPercent ? '%' : ''), base)

  return (
    <span className="inline-flex items-center gap-1 flex-shrink-0">
      {equivalent && (
        <span className="text-xs text-ink-muted tabular-nums">{equivalent}</span>
      )}
      <input
        type="text"
        inputMode="decimal"
        value={shown}
        onChange={e => onChange(nextAmount(e.target.value, { sign, isPercent, signed }))}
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

function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-1 text-sm text-accent-ink hover:text-accent-ink-strong focus:outline-none focus-visible:underline underline-offset-2 min-h-11 px-1"
    >
      + Add fee / discount
    </button>
  )
}

/**
 * The stored amount after the input's text changes to `raw`. A "%" typed in
 * the input flips percent mode, like the unit switch. In a signed amount, a
 * "-" typed in flips it between fee and discount.
 */
function nextAmount(raw: string, current: { sign: string; isPercent: boolean; signed: boolean }): string {
  const { isPercent: rawIsPercent, numeric } = splitAmountInput(raw)
  const percent = rawIsPercent ? !current.isPercent : current.isPercent
  let sign = current.sign
  let digits = numeric
  if (current.signed && digits.trim().startsWith('-')) {
    sign = sign ? '' : '-'
    digits = stripSign(digits)
  }
  return sign + digits + (percent ? '%' : '')
}

// ─── Wide table ───────────────────────────────────────────────────────────────

/**
 * The wide-screen layout. Each row reads like a summary line ("+ Tax 8.875%",
 * "− Coupon 10%") with its options as plain checkboxes after the amount, so
 * the values stand out and only the chosen state is spelled out.
 *
 * The columns follow the items table's grid (see billColumns.ts), so names
 * and amounts line up with the items' descriptions and prices.
 */
function WideTable({
  tax,
  tip,
  tipBase,
  tipDiscountBase,
  tipFeeBase,
  additionalFees,
  taxAmountBase,
  tipAmountBase,
  participantCount,
  feeBase,
  showTipDiscount,
  showTipFee,
  onSetTax,
  onSetTip,
  onSetTipBase,
  onSetTipDiscountBase,
  onSetTipFeeBase,
  onAdd,
  focusId,
  onUpdateFee,
  onRemoveFee,
}: {
  tax: string
  tip: string
  tipBase: FeesBase
  tipDiscountBase: TipDiscountBase
  tipFeeBase: TipFeeBase
  additionalFees: AdditionalFee[]
  taxAmountBase: number
  tipAmountBase: number
  participantCount: number
  feeBase: (fee: AdditionalFee) => number
  showTipDiscount: boolean
  showTipFee: boolean
  onSetTax: (v: string) => void
  onSetTip: (v: string) => void
  onSetTipBase: (b: FeesBase) => void
  onSetTipDiscountBase: (b: TipDiscountBase) => void
  onSetTipFeeBase: (b: TipFeeBase) => void
  onAdd: () => void
  // A just-added row, whose name field takes focus.
  focusId: string | null
  onUpdateFee: (fee: AdditionalFee) => void
  onRemoveFee: (id: string) => void
}) {
  const tipIsPercent = splitAmountInput(tip).isPercent

  return (
    <div className="mb-4 overflow-x-auto overscroll-x-none -mx-4 px-4">
      <table
        aria-label="Tax, tip, and fees"
        className="w-full table-fixed text-sm border-collapse"
        style={{ minWidth: billTableMinWidth(participantCount) }}
      >
        {/* The items table's column grid; options take the people's columns. */}
        <colgroup>
          <col className={BILL_COLUMN.handle} />
          <col className={BILL_COLUMN.name} />
          <col className={BILL_COLUMN.price} />
          <col />
          <col className={BILL_COLUMN.remove} />
        </colgroup>
        <tbody>
          <WideRow sign="+" name={<span className="text-ink-mid">Tax</span>}>
            {WideAmount({ value: tax, onChange: onSetTax, label: 'Tax amount', base: taxAmountBase })}
          </WideRow>
          <WideRow
            sign="+"
            name={<span className="text-ink-mid">Tip</span>}
            options={
              <>
                <OptionCheckbox
                  label="after tax"
                  checked={tipBase === 'post-tax'}
                  disabled={!tipIsPercent}
                  onChange={c => onSetTipBase(c ? 'post-tax' : 'pre-tax')}
                />
                {showTipDiscount && (
                  <OptionCheckbox
                    label="after discounts"
                    checked={tipDiscountBase === 'post-discount'}
                    onChange={c => onSetTipDiscountBase(c ? 'post-discount' : 'pre-discount')}
                  />
                )}
                {showTipFee && (
                  <OptionCheckbox
                    label="after fees"
                    checked={tipFeeBase === 'post-fee'}
                    onChange={c => onSetTipFeeBase(c ? 'post-fee' : 'pre-fee')}
                  />
                )}
              </>
            }
          >
            {WideAmount({ value: tip, onChange: onSetTip, label: 'Tip amount', base: tipAmountBase })}
          </WideRow>
          {additionalFees.map(fee => (
            <WideFeeRow
              key={fee.id}
              fee={fee}
              base={feeBase(fee)}
              autoFocus={focusId === fee.id}
              onChange={onUpdateFee}
              onRemove={() => onRemoveFee(fee.id)}
              onLeaveBlank={() => onRemoveFee(fee.id)}
            />
          ))}
        </tbody>
      </table>
      <AddButton onClick={onAdd} />
      <p className="text-xs text-ink-muted">
        Unchecked means before: a fee before tax changes what tax is charged on. A tip can be figured after tax only as a %.
      </p>
    </div>
  )
}

/**
 * One row of the wide table. `sign` sits in the drag-handle column; `amount`
 * renders the amount and its unit chip, which span the price column and the
 * start of the options column.
 */
function WideRow({
  sign,
  name,
  children,
  options,
  remove,
  onLeave,
}: {
  sign: ReactNode
  name: ReactNode
  // The amount input and what follows it (unit, equivalent).
  children: [ReactNode, ReactNode] | ReactNode
  options?: ReactNode
  remove?: ReactNode
  // Called when focus moves out of the row.
  onLeave?: () => void
}) {
  const [amount, rest] = Array.isArray(children) ? children : [children, null]
  // Safari doesn't focus a button on click, so clicking one of this row's
  // buttons blurs the row's field with nowhere to go. A press inside the row
  // marks that blur as staying in the row.
  const pressedInside = useRef(false)

  function handleBlur(e: React.FocusEvent<HTMLTableRowElement>) {
    if (!onLeave) return
    const stayed = pressedInside.current || e.currentTarget.contains(e.relatedTarget as Node | null)
    pressedInside.current = false
    if (!stayed) onLeave()
  }

  return (
    // Tall enough for a remove button, so rows without one match those with one.
    <tr
      className="h-11 border-b border-line-faint"
      onPointerDown={() => {
        pressedInside.current = true
        // The blur, if any, comes with the press; clear the mark after it.
        setTimeout(() => (pressedInside.current = false))
      }}
      onBlur={handleBlur}
    >
      <td className="py-1 w-6 text-center">{sign}</td>
      <td className="py-1 pr-3">{name}</td>
      <td className="py-1 px-2 text-right">{amount}</td>
      <td className="py-1 pr-2">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {rest}
          {options}
        </span>
      </td>
      {/* Same cell and button size as the items' remove buttons, so the ×s line up. */}
      <td className="py-1 text-center">{remove}</td>
    </tr>
  )
}

/**
 * The amount input for the wide table, as a pair: the input (for the price
 * column) and its % chip with the equivalent in the other unit (for the
 * column after it).
 */
function WideAmount({
  value,
  onChange,
  label,
  base,
  signed = false,
  discount = false,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  base: number
  signed?: boolean
  discount?: boolean
}): [ReactNode, ReactNode] {
  const { isPercent, numeric } = splitAmountInput(value)
  const sign = signed && numeric.trim().startsWith('-') ? '-' : ''
  const shown = signed ? stripSign(numeric) : numeric
  const invalid = shown !== '' && !isValidAmount(shown)
  const equivalent = invalid ? null : getAmountEquivalent(shown + (isPercent ? '%' : ''), base)

  return [
    <input
      key="input"
      type="text"
      inputMode="decimal"
      value={shown}
      onChange={e => onChange(nextAmount(e.target.value, { sign, isPercent, signed }))}
      placeholder="0"
      aria-label={label}
      aria-invalid={invalid}
      className={`w-16 text-right bg-transparent border-0 border-b border-dashed focus:outline-none py-0.5 tabular-nums placeholder-ink-ghost ${
        invalid ? 'border-danger-line-strong text-danger-ink' : 'border-line-strong focus:border-line-focus text-ink'
      }`}
    />,
    <span key="unit" className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChange(sign + shown + (isPercent ? '' : '%'))}
        aria-label={isPercent ? 'Switch to dollar amount' : 'Switch to percentage'}
        aria-pressed={isPercent}
        className={`text-xs px-1 py-0.5 rounded border transition-colors ${
          isPercent
            ? 'border-accent-line-strong text-accent-ink bg-accent-soft'
            : 'border-line-strong text-ink-muted hover:border-line-hover hover:text-ink-mid'
        }`}
      >
        %
      </button>
      {/* A fixed-width slot, so the options after it line up from row to row. */}
      {invalid ? (
        <span role="alert" className="text-xs text-danger-ink">Invalid amount</span>
      ) : (
        <span className={`text-xs tabular-nums w-16 ${discount ? 'text-success-ink' : 'text-ink-muted'}`}>{equivalent}</span>
      )}
    </span>,
  ]
}

/** A small checkbox whose label names the checked state, such as "after tax". */
function OptionCheckbox({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className={`inline-flex items-center gap-1 text-xs select-none ${disabled ? 'text-ink-faint cursor-not-allowed' : 'text-ink-muted cursor-pointer'}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
        className="rounded border-line-strong text-accent-ink focus:ring-ring h-3.5 w-3.5"
      />
      {label}
    </label>
  )
}

function WideFeeRow({
  fee,
  base,
  autoFocus,
  onChange,
  onRemove,
  onLeaveBlank,
}: {
  fee: AdditionalFee
  base: number
  autoFocus: boolean
  onChange: (fee: AdditionalFee) => void
  onRemove: () => void
  // Called when focus leaves the row while it's still blank.
  onLeaveBlank: () => void
}) {
  const isDiscount = isDiscountAmount(fee.amount)
  const kind = isDiscount ? 'discount' : 'fee'
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus()
  }, [autoFocus])

  return (
    <WideRow
      onLeave={() => {
        if (isBlankFee(fee)) onLeaveBlank()
      }}
      sign={
        <button
          type="button"
          onClick={() => onChange(withKind(fee, !isDiscount))}
          aria-label={isDiscount ? `${fee.name || 'Discount'}: switch to a fee` : `${fee.name || 'Fee'}: switch to a discount`}
          title={isDiscount ? 'Discount. Click to make it a fee.' : 'Fee. Click to make it a discount.'}
          className={`w-6 min-h-8 rounded text-base leading-none hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isDiscount ? 'text-success-ink' : 'text-ink-mid'
          }`}
        >
          {isDiscount ? '−' : '+'}
        </button>
      }
      name={
        <input
          ref={nameRef}
          type="text"
          value={fee.name}
          onChange={e => onChange({ ...fee, name: e.target.value })}
          placeholder={isDiscount ? 'Discount name' : 'Fee name'}
          aria-label={isDiscount ? 'Discount name' : 'Fee name'}
          maxLength={NAME_MAX_LENGTH}
          className={`w-full bg-transparent border-0 border-b border-dashed border-line-strong focus:border-line-focus focus:outline-none py-0.5 placeholder-ink-ghost ${
            isDiscount ? 'text-success-ink' : 'text-ink'
          }`}
        />
      }
      options={
        <OptionCheckbox
          label="after tax"
          checked={fee.base === 'post-tax'}
          onChange={c => onChange({ ...fee, base: c ? 'post-tax' : 'pre-tax' })}
        />
      }
      remove={
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${fee.name || kind}`}
          className="text-ink-ghost hover:text-danger-icon focus:outline-none focus-visible:text-danger-icon transition-colors min-h-11 min-w-11 flex items-center justify-center"
        >
          <span aria-hidden="true">×</span>
        </button>
      }
    >
      {WideAmount({
        value: fee.amount,
        onChange: amount => onChange({ ...fee, amount }),
        label: `${fee.name || kind} amount`,
        base,
        signed: true,
        discount: isDiscount,
      })}
    </WideRow>
  )
}
