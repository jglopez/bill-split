import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaxTipSection } from './TaxTipSection'
import { SM_BREAKPOINT_PX } from '../hooks/useIsMobile'
import type { AdditionalFee } from '../types'

const DEFAULT_WIDTH = window.innerWidth

function setInnerWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true })
  window.dispatchEvent(new Event('resize'))
}

afterEach(() => {
  setInnerWidth(DEFAULT_WIDTH)
})

function baseProps() {
  return {
    tax: '',
    tip: '',
    tipBase: 'pre-tax' as const,
    tipDiscountBase: 'pre-discount' as const,
    tipFeeBase: 'pre-fee' as const,
    additionalFees: [] as AdditionalFee[],
    totalSubtotal: 100,
    adjustedTotalSubtotal: 100,
    tipAmountBase: 100,
    taxAmountBase: 100,
    participantCount: 2,
    totalTax: 0,
    onSetTax: vi.fn(),
    onSetTip: vi.fn(),
    onSetTipBase: vi.fn(),
    onSetTipDiscountBase: vi.fn(),
    onSetTipFeeBase: vi.fn(),
    onAddFee: vi.fn((): string => 'f-new'),
    onUpdateFee: vi.fn(),
    onRemoveFee: vi.fn(),
  }
}

const line = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}\\b`) })

const service: AdditionalFee = { id: 'f1', name: 'Service', amount: '10%', base: 'pre-tax' }
const coupon: AdditionalFee = { id: 'f2', name: 'Coupon', amount: '-5', base: 'post-tax' }

describe('TaxTipSection on a phone', () => {
  beforeEach(() => setInnerWidth(SM_BREAKPOINT_PX - 1))

  it('starts with every line closed and shows each line’s rate and real amount', () => {
    render(<TaxTipSection {...baseProps()} tax="8.5%" totalTax={7.65} tip="20%" />)
    expect(line('Tax')).toHaveAttribute('aria-expanded', 'false')
    expect(line('Tax')).toHaveTextContent('8.5%')
    // The real tax, not the rate applied to the raw subtotal.
    expect(line('Tax')).toHaveTextContent('$7.65')
    expect(line('Tip')).toHaveTextContent('$20.00')
    expect(screen.queryByLabelText('Tax amount')).not.toBeInTheDocument()
  })

  it('shows a dash for a line with nothing entered', () => {
    render(<TaxTipSection {...baseProps()} />)
    expect(line('Tax')).toHaveTextContent('—')
  })

  it('opens a line on tap and calls onSetTax when the tax input changes', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} />)
    await user.click(line('Tax'))
    expect(line('Tax')).toHaveAttribute('aria-expanded', 'true')
    await user.type(screen.getByLabelText('Tax amount'), '5')
    expect(props.onSetTax).toHaveBeenCalledWith('5')
  })

  it('keeps only one line open at a time', async () => {
    const user = userEvent.setup()
    render(<TaxTipSection {...baseProps()} />)
    await user.click(line('Tax'))
    await user.click(line('Tip'))
    expect(line('Tax')).toHaveAttribute('aria-expanded', 'false')
    expect(line('Tip')).toHaveAttribute('aria-expanded', 'true')
    await user.click(line('Tip'))
    expect(line('Tip')).toHaveAttribute('aria-expanded', 'false')
  })

  it('flags an invalid tax amount on its line and its input', async () => {
    const user = userEvent.setup()
    render(<TaxTipSection {...baseProps()} tax="abc" />)
    expect(line('Tax')).toHaveTextContent('Invalid amount')
    await user.click(line('Tax'))
    expect(screen.getByLabelText('Tax amount')).toHaveAttribute('aria-invalid', 'true')
  })

  it('calls onSetTip when the tip input changes', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} />)
    await user.click(line('Tip'))
    await user.type(screen.getByLabelText('Tip amount'), '2')
    expect(props.onSetTip).toHaveBeenCalledWith('2')
  })

  it('switches the tip to percent with its unit switch or a typed "%"', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} tip="20" />)
    await user.click(line('Tip'))
    const unit = screen.getByRole('radiogroup', { name: 'Tip amount unit' })
    await user.click(within(unit).getByRole('radio', { name: '%' }))
    expect(props.onSetTip).toHaveBeenLastCalledWith('20%')
    await user.type(screen.getByLabelText('Tip amount'), '%')
    expect(props.onSetTip).toHaveBeenLastCalledWith('20%')
  })

  it('disables the tip’s before/after tax choice for a dollar tip and says why', async () => {
    const user = userEvent.setup()
    render(<TaxTipSection {...baseProps()} tip="20" />)
    await user.click(line('Tip'))
    expect(screen.getByRole('radio', { name: 'After tax' })).toBeDisabled()
    expect(screen.getByText('Only for a % tip.')).toBeInTheDocument()
  })

  it('lets a percent tip be figured after tax', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} tip="20%" />)
    expect(line('Tip')).toHaveTextContent('before tax')
    await user.click(line('Tip'))
    await user.click(screen.getByRole('radio', { name: 'After tax' }))
    expect(props.onSetTipBase).toHaveBeenCalledWith('post-tax')
  })

  it('offers the tip only the discount and fee choices that apply', async () => {
    const user = userEvent.setup()
    render(<TaxTipSection {...baseProps()} tip="20%" additionalFees={[{ ...coupon, base: 'pre-tax' }, { ...service, base: 'post-tax' }]} />)
    await user.click(line('Tip'))
    expect(screen.getByRole('radiogroup', { name: 'Tip before or after discounts' })).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Tip before or after fees' })).not.toBeInTheDocument()
  })

  it('offers the tip’s discount choice when a pre-tax discount exists', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} tip="20%" additionalFees={[{ ...coupon, base: 'pre-tax' }]} />)
    expect(line('Tip')).toHaveTextContent('before discounts')
    await user.click(line('Tip'))
    const group = screen.getByRole('radiogroup', { name: 'Tip before or after discounts' })
    await user.click(within(group).getByRole('radio', { name: 'After' }))
    expect(props.onSetTipDiscountBase).toHaveBeenCalledWith('post-discount')
  })

  it('offers the tip’s fee choice when a pre-tax surcharge exists', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} tip="20%" additionalFees={[service]} />)
    await user.click(line('Tip'))
    const group = screen.getByRole('radiogroup', { name: 'Tip before or after fees' })
    await user.click(within(group).getByRole('radio', { name: 'After' }))
    expect(props.onSetTipFeeBase).toHaveBeenCalledWith('post-fee')
  })

  it('does not offer the tip’s fee choice for a blank fee', async () => {
    const user = userEvent.setup()
    render(<TaxTipSection {...baseProps()} tip="20%" additionalFees={[{ id: 'f', name: '', amount: '', base: 'pre-tax' }]} />)
    await user.click(line('Tip'))
    expect(screen.queryByRole('radiogroup', { name: 'Tip before or after fees' })).not.toBeInTheDocument()
  })

  it('shows the rate a dollar amount works out to on each line', () => {
    render(
      <TaxTipSection
        {...baseProps()}
        tax="8"
        totalTax={8}
        taxAmountBase={80}
        tip="15"
        tipAmountBase={75}
        additionalFees={[coupon]}
        adjustedTotalSubtotal={100}
      />,
    )
    expect(line('Tax')).toHaveTextContent('$8.00 (10%)')
    expect(line('Tip')).toHaveTextContent('$15.00 (20%)')
    // The coupon is after tax, so it's sized against subtotal plus tax.
    expect(line('Coupon')).toHaveTextContent('$5.00 (~4.63%)')
  })

  it('shows the live equivalent in the other unit beside an amount input', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<TaxTipSection {...baseProps()} tip="18" tipAmountBase={90} />)
    await user.click(line('Tip'))
    expect(within(screen.getByLabelText('Tip amount').parentElement!).getByText('20%')).toBeInTheDocument()
    rerender(<TaxTipSection {...baseProps()} tip="18%" tipAmountBase={90} />)
    expect(within(screen.getByLabelText('Tip amount').parentElement!).getByText('$16.20')).toBeInTheDocument()
  })

  it('shows a discount’s equivalent without its sign', async () => {
    const user = userEvent.setup()
    render(<TaxTipSection {...baseProps()} additionalFees={[{ ...coupon, base: 'pre-tax' }]} />)
    await user.click(line('Coupon'))
    expect(within(screen.getByLabelText('Coupon amount').parentElement!).getByText('5%')).toBeInTheDocument()
  })

  it('flags an invalid tip amount', () => {
    render(<TaxTipSection {...baseProps()} tip="abc" />)
    expect(line('Tip')).toHaveTextContent('Invalid amount')
  })

  it('shows each fee and discount with its rule and signed amount', () => {
    render(<TaxTipSection {...baseProps()} additionalFees={[service, coupon]} totalTax={8} />)
    expect(line('Service')).toHaveTextContent('10% · before tax')
    expect(line('Service')).toHaveTextContent('$10.00')
    expect(line('Coupon')).toHaveTextContent('$5.00 (~4.63%) · after tax')
    expect(line('Coupon')).toHaveTextContent('−$5.00')
  })

  it('names an unnamed fee or discount by its kind', () => {
    render(<TaxTipSection {...baseProps()} additionalFees={[{ ...service, name: '' }, { ...coupon, name: '' }]} />)
    expect(line('Fee')).toBeInTheDocument()
    expect(line('Discount')).toBeInTheDocument()
  })

  it('calls onUpdateFee when a fee name is edited', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[service]} />)
    await user.click(line('Service'))
    await user.type(screen.getByLabelText('Fee name'), 'X')
    expect(props.onUpdateFee).toHaveBeenCalledWith({ ...service, name: 'ServiceX' })
  })

  it('shows a discount’s amount unsigned and keeps its sign on edits', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[coupon]} />)
    await user.click(line('Coupon'))
    const input = screen.getByLabelText('Coupon amount')
    expect(input).toHaveValue('5')
    await user.type(input, '0')
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...coupon, amount: '-50' })
  })

  it('switches a fee to a discount and back', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const { rerender } = render(<TaxTipSection {...props} additionalFees={[{ ...service, amount: '5' }]} />)
    await user.click(line('Service'))
    await user.click(screen.getByRole('radio', { name: 'Discount' }))
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '-5' })
    rerender(<TaxTipSection {...props} additionalFees={[{ ...service, amount: '-5' }]} />)
    await user.click(screen.getByRole('radio', { name: 'Fee' }))
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '5' })
  })

  it('flips a fee to a discount when "-" is typed in its amount', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[{ ...service, amount: '' }]} />)
    await user.click(line('Service'))
    await user.type(screen.getByLabelText('Service amount'), '-')
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '-' })
  })

  it('sets a fee to apply after tax', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[service]} />)
    await user.click(line('Service'))
    await user.click(screen.getByRole('radio', { name: 'After tax' }))
    expect(props.onUpdateFee).toHaveBeenCalledWith({ ...service, base: 'post-tax' })
  })

  it('flags an invalid fee amount', () => {
    render(<TaxTipSection {...baseProps()} additionalFees={[{ ...service, amount: 'abc' }]} />)
    expect(line('Service')).toHaveTextContent('Invalid amount')
  })

  it('calls onRemoveFee from the fee’s editor', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[coupon]} />)
    await user.click(line('Coupon'))
    await user.click(screen.getByRole('button', { name: 'Remove discount' }))
    expect(props.onRemoveFee).toHaveBeenCalledWith('f2')
  })

  it('adds a line and opens it with its name focused', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const { rerender } = render(<TaxTipSection {...props} />)
    await user.click(screen.getByRole('button', { name: '+ Add fee / discount' }))
    expect(props.onAddFee).toHaveBeenCalled()
    rerender(<TaxTipSection {...props} additionalFees={[{ id: 'f-new', name: '', amount: '', base: 'pre-tax' }]} />)
    expect(line('Fee')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Fee name')).toHaveFocus()
  })

  it('drops a fee that was closed while still blank', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const named: AdditionalFee = { id: 'f-blank', name: 'x', amount: '-', base: 'pre-tax' }
    const { rerender } = render(<TaxTipSection {...props} additionalFees={[named]} />)
    await user.click(line('x'))
    rerender(<TaxTipSection {...props} additionalFees={[{ ...named, name: '  ' }]} />)
    expect(props.onRemoveFee).not.toHaveBeenCalled()
    await user.click(line('Tax'))
    expect(props.onRemoveFee).toHaveBeenCalledWith('f-blank')
  })

  it.each([
    ['nothing', ''],
    ['a lone sign', '-'],
    ['a lone "%"', '%'],
    ['spaces', '  '],
  ])('drops a blank fee saved earlier, with %s as its amount, when the section shows', (_label, amount) => {
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[{ id: 'f-old', name: ' ', amount, base: 'pre-tax' }, service]} />)
    expect(props.onRemoveFee).toHaveBeenCalledTimes(1)
    expect(props.onRemoveFee).toHaveBeenCalledWith('f-old')
  })

  it('keeps a fee with only a name or only an amount', () => {
    const props = baseProps()
    render(
      <TaxTipSection
        {...props}
        additionalFees={[
          { id: 'f-name', name: 'Corkage', amount: '', base: 'pre-tax' },
          { id: 'f-amount', name: '', amount: '5', base: 'pre-tax' },
        ]}
      />,
    )
    expect(props.onRemoveFee).not.toHaveBeenCalled()
  })

  it('keeps a closed fee that has a name or an amount', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[{ ...service, amount: '' }]} />)
    await user.click(line('Service'))
    await user.click(line('Service'))
    expect(props.onRemoveFee).not.toHaveBeenCalled()
  })
})

describe('TaxTipSection on a wide screen', () => {
  beforeEach(() => setInnerWidth(SM_BREAKPOINT_PX))

  it('shows every option at once, with nothing to open', () => {
    render(<TaxTipSection {...baseProps()} tip="20%" additionalFees={[service, { ...coupon, base: 'pre-tax' }]} />)
    expect(screen.queryByRole('button', { expanded: false })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tax amount')).toBeInTheDocument()
    expect(screen.getByLabelText('Tip amount')).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox', { name: 'after tax' })).toHaveLength(3)
    expect(screen.getByRole('checkbox', { name: 'after discounts' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'after fees' })).toBeInTheDocument()
  })

  it('shows each row as a sign, a name, and an amount', () => {
    render(<TaxTipSection {...baseProps()} additionalFees={[service, coupon]} />)
    const rows = screen.getAllByRole('row')
    expect(rows.map(r => r.cells[0].textContent)).toEqual(['+', '+', '+', '−'])
    expect(rows[0]).toHaveTextContent('Tax')
    expect(screen.getByLabelText('Coupon amount')).toHaveValue('5')
  })

  it('shows each amount’s equivalent in the other unit after it', () => {
    render(<TaxTipSection {...baseProps()} tip="15" tipAmountBase={75} additionalFees={[service]} />)
    const tipRow = screen.getByLabelText('Tip amount').closest('tr')!
    expect(within(tipRow).getByText('20%')).toBeInTheDocument()
    const serviceRow = screen.getByLabelText('Service amount').closest('tr')!
    expect(within(serviceRow).getByText('$10.00')).toBeInTheDocument()
  })

  it('lets a percent tip be figured after tax, but not a dollar tip', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const { rerender } = render(<TaxTipSection {...props} tip="20" />)
    expect(screen.getByRole('checkbox', { name: 'after tax' })).toBeDisabled()
    rerender(<TaxTipSection {...props} tip="20%" />)
    await user.click(screen.getByRole('checkbox', { name: 'after tax' }))
    expect(props.onSetTipBase).toHaveBeenCalledWith('post-tax')
  })

  it('sets the tip’s discount and fee choices', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} tip="20%" additionalFees={[service, { ...coupon, base: 'pre-tax' }]} />)
    await user.click(screen.getByRole('checkbox', { name: 'after discounts' }))
    expect(props.onSetTipDiscountBase).toHaveBeenCalledWith('post-discount')
    await user.click(screen.getByRole('checkbox', { name: 'after fees' }))
    expect(props.onSetTipFeeBase).toHaveBeenCalledWith('post-fee')
  })

  it('edits a fee in place', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[{ ...service, amount: '5' }]} />)
    await user.click(screen.getByRole('button', { name: 'Service: switch to a discount' }))
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '-5' })
    await user.click(screen.getAllByRole('checkbox', { name: 'after tax' })[1])
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '5', base: 'post-tax' })
    await user.click(screen.getAllByRole('button', { name: 'Switch to percentage' })[2])
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '5%' })
    await user.click(screen.getByRole('button', { name: 'Remove Service' }))
    expect(props.onRemoveFee).toHaveBeenCalledWith('f1')
  })

  it('flips a fee to a discount when "-" is typed in its amount', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[{ ...service, amount: '' }]} />)
    await user.type(screen.getByLabelText('Service amount'), '-')
    expect(props.onUpdateFee).toHaveBeenLastCalledWith({ ...service, amount: '-' })
  })

  it('flags an invalid fee amount', () => {
    render(<TaxTipSection {...baseProps()} additionalFees={[{ ...service, amount: 'abc' }]} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid amount')
  })

  it('focuses a new row’s name, and drops the row if focus leaves it blank', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const { rerender } = render(<TaxTipSection {...props} />)
    await user.click(screen.getByRole('button', { name: '+ Add fee / discount' }))
    rerender(<TaxTipSection {...props} additionalFees={[{ id: 'f-new', name: '', amount: '', base: 'pre-tax' }]} />)
    expect(screen.getByLabelText('Fee name')).toHaveFocus()
    // Moving within the row keeps it.
    await user.click(screen.getByLabelText('fee amount'))
    expect(props.onRemoveFee).not.toHaveBeenCalled()
    await user.click(screen.getByLabelText('Tax amount'))
    expect(props.onRemoveFee).toHaveBeenCalledWith('f-new')
  })

  it('keeps a row that focus leaves once something is entered', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TaxTipSection {...props} additionalFees={[{ id: 'f1', name: 'Corkage', amount: '', base: 'pre-tax' }]} />)
    await user.click(screen.getByLabelText('Fee name'))
    await user.click(screen.getByLabelText('Tax amount'))
    expect(props.onRemoveFee).not.toHaveBeenCalled()
  })

  it('keeps a blank row while one of its buttons is pressed', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const { rerender } = render(<TaxTipSection {...props} />)
    await user.click(screen.getByRole('button', { name: '+ Add fee / discount' }))
    rerender(<TaxTipSection {...props} additionalFees={[{ id: 'f-new', name: '', amount: '', base: 'pre-tax' }]} />)
    await user.click(screen.getByRole('button', { name: 'Fee: switch to a discount' }))
    expect(props.onRemoveFee).not.toHaveBeenCalled()
  })
})
