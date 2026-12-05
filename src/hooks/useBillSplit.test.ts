// Pure-function tests for isBillState and the useBillSplit reducer.
// Run with: npm test

import { hasItemsToClear, isBillBlank, isBillState, reducer, DEFAULT_STATE, useBillSplit } from './useBillSplit'
import type { BillState } from '../types'
import { CURRENT_BILL_VERSION } from '../lib/migrations'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const validState = {
  name: 'Dinner',
  participants: [{ id: 'a', name: 'Alice' }],
  items: [{ id: 'i1', name: 'Tacos', price: '10.00', assignedTo: null }],
  tax: '8%',
  tip: '18%',
  tipBase: 'pre-tax',
  tipDiscountBase: 'pre-discount',
  tipFeeBase: 'pre-fee',
  additionalFees: [{ id: 'f1', name: 'Service', amount: '2', base: 'pre-tax' }],
  payerMode: 'single',
  singlePayerId: 'a',
  amountPaid: {},
}

describe('isBillState', () => {
  it('valid fully-populated state returns true', () => {
    expect(isBillState(validState)).toBe(true)
  })

  it('valid state with empty arrays returns true', () => {
    expect(isBillState({ ...validState, participants: [], items: [], additionalFees: [] })).toBe(true)
  })

  it('null returns false', () => {
    expect(!isBillState(null)).toBe(true)
  })

  it('non-object returns false', () => {
    expect(!isBillState('string')).toBe(true)
    expect(!isBillState(42)).toBe(true)
  })

  it('missing top-level field returns false', () => {
    const { tax: _tax, ...noTax } = validState
    expect(!isBillState(noTax)).toBe(true)
  })

  it('missing tip bases return false (older bills are upgraded before this check)', () => {
    const { tipDiscountBase: _d, ...noDiscountBase } = validState
    const { tipFeeBase: _f, ...noFeeBase } = validState
    expect(isBillState(noDiscountBase)).toBe(false)
    expect(isBillState(noFeeBase)).toBe(false)
  })

  it('invalid tip bases return false', () => {
    expect(isBillState({ ...validState, tipDiscountBase: 'sometimes' })).toBe(false)
    expect(isBillState({ ...validState, name: 5 })).toBe(false)
    expect(isBillState({ ...validState, tipFeeBase: 42 })).toBe(false)
  })

  it('items: [null] returns false', () => {
    expect(!isBillState({ ...validState, items: [null] })).toBe(true)
  })

  it('items: [{ garbage: 1 }] returns false', () => {
    expect(!isBillState({ ...validState, items: [{ garbage: 1 }] })).toBe(true)
  })

  it('item with non-string price returns false', () => {
    const badItem = { id: 'i1', name: 'x', price: 10, assignedTo: null }
    expect(!isBillState({ ...validState, items: [badItem] })).toBe(true)
  })

  it('item with string assignedTo returns false', () => {
    const badItem = { id: 'i1', name: 'x', price: '10', assignedTo: 'alice' }
    expect(!isBillState({ ...validState, items: [badItem] })).toBe(true)
  })

  it('item with boolean taxable value is valid', () => {
    const itemWithTaxable = { id: 'i1', name: 'x', price: '10', assignedTo: null, taxable: false }
    expect(isBillState({ ...validState, items: [itemWithTaxable] })).toBe(true)
  })

  it('item with non-boolean taxable returns false', () => {
    const badItem = { id: 'i1', name: 'x', price: '10', assignedTo: null, taxable: 'yes' }
    expect(!isBillState({ ...validState, items: [badItem] })).toBe(true)
  })

  it('participants: [null] returns false', () => {
    expect(!isBillState({ ...validState, participants: [null] })).toBe(true)
  })

  it('participant missing id returns false', () => {
    expect(!isBillState({ ...validState, participants: [{ name: 'Alice' }] })).toBe(true)
  })

  it('additionalFees: [null] returns false', () => {
    expect(!isBillState({ ...validState, additionalFees: [null] })).toBe(true)
  })

  it('fee with invalid base returns false', () => {
    const badFee = { id: 'f1', name: 'x', amount: '2', base: 'with-tax' }
    expect(!isBillState({ ...validState, additionalFees: [badFee] })).toBe(true)
  })

  it('invalid tipBase returns false', () => {
    expect(!isBillState({ ...validState, tipBase: 'with-tax' })).toBe(true)
  })

  it('invalid payerMode returns false', () => {
    expect(!isBillState({ ...validState, payerMode: 'group' })).toBe(true)
  })
})

describe('hasItemsToClear', () => {
  it('is false for a bill with only the blank row and no name', () => {
    expect(hasItemsToClear(DEFAULT_STATE)).toBe(false)
  })

  it('is true when an item has a name or price, or the bill has a name', () => {
    const blank = DEFAULT_STATE.items[0]
    expect(hasItemsToClear({ ...DEFAULT_STATE, items: [{ ...blank, name: 'Taco' }] })).toBe(true)
    expect(hasItemsToClear({ ...DEFAULT_STATE, items: [{ ...blank, price: '5' }] })).toBe(true)
    expect(hasItemsToClear({ ...DEFAULT_STATE, name: 'Dinner' })).toBe(true)
  })
})

describe('reducer', () => {
  const p1 = { id: 'p1', name: 'Alice' }
  const p2 = { id: 'p2', name: 'Bob' }

  function baseState(overrides: Partial<BillState> = {}): BillState {
    return { ...DEFAULT_STATE, ...overrides }
  }

  it('SET_NAME sets the bill name', () => {
    expect(reducer(baseState(), { type: 'SET_NAME', value: 'Dinner' }).name).toEqual('Dinner')
  })

  it('RESET returns DEFAULT_STATE and clears the name', () => {
    const state = baseState({ tax: '10%', name: 'Dinner', participants: [p1] })
    expect(reducer(state, { type: 'RESET' })).toEqual(DEFAULT_STATE)
  })

  describe('CLEAR_PARTICIPANTS', () => {
    const fee = { id: 'f1', name: 'Service', amount: '5', base: 'pre-tax' as const }
    const populated = baseState({
      name: 'Dinner',
      participants: [p1, p2],
      items: [
        { id: 'i1', name: 'Taco', price: '5', assignedTo: ['p1'] },
        { id: 'i2', name: 'Soda', price: '2', assignedTo: [], taxable: false },
        { id: 'i3', name: 'Chips', price: '3', assignedTo: null },
        { id: 'i4', name: '', price: '', assignedTo: null },
      ],
      tax: '8%',
      tip: '20%',
      tipBase: 'post-tax',
      additionalFees: [fee],
      payerMode: 'multiple',
      singlePayerId: 'p2',
      amountPaid: { p1: '6', p2: '4' },
    })
    const next = reducer(populated, { type: 'CLEAR_PARTICIPANTS' })

    it('removes every participant', () => {
      expect(next.participants).toEqual([])
    })

    it('leaves no stale participant IDs in items, payer, or amounts paid', () => {
      expect(next.items.every(item => item.assignedTo === null)).toBe(true)
      expect(next.singlePayerId).toBe('')
      expect(next.amountPaid).toEqual({})
    })

    it('keeps items, tax, tip, fees, name, and payer mode', () => {
      expect(next.items.map(({ id, name, price, taxable }) => ({ id, name, price, taxable }))).toEqual(
        populated.items.map(({ id, name, price, taxable }) => ({ id, name, price, taxable })),
      )
      expect(next).toMatchObject({
        name: 'Dinner',
        tax: '8%',
        tip: '20%',
        tipBase: 'post-tax',
        additionalFees: [fee],
        payerMode: 'multiple',
      })
    })
  })

  describe('CLEAR_ITEMS', () => {
    const fee = { id: 'f1', name: 'Coupon', amount: '-10%', base: 'pre-tax' as const }
    const populated = baseState({
      name: 'Dinner',
      participants: [p1, p2],
      items: [
        { id: 'i1', name: 'Taco', price: '5', assignedTo: ['p1'] },
        { id: 'i2', name: '', price: '', assignedTo: null },
      ],
      tax: '8%',
      tip: '20%',
      additionalFees: [fee],
      singlePayerId: 'p1',
      amountPaid: { p1: '6' },
    })
    const next = reducer(populated, { type: 'CLEAR_ITEMS' })

    it('leaves only the trailing blank row', () => {
      expect(next.items).toHaveLength(1)
      expect(next.items[0]).toMatchObject({ name: '', price: '', assignedTo: null })
    })

    it('clears the bill name', () => {
      expect(next.name).toBe('')
    })

    it('keeps participants, tax, tip, fees, and payer', () => {
      expect(next).toEqual({ ...populated, name: '', items: next.items })
    })
  })

  it('LOAD replaces the bill and restores the trailing blank row', () => {
    const loaded = baseState({ name: 'Shared', participants: [p1], items: [{ id: 'i1', name: 'Taco', price: '5', assignedTo: null }] })
    const next = reducer(baseState({ name: 'Mine', participants: [p2] }), { type: 'LOAD', state: loaded })
    expect(next.name).toBe('Shared')
    expect(next.participants).toEqual([p1])
    expect(next.items).toHaveLength(2)
    expect(next.items[1]).toMatchObject({ name: '', price: '' })
  })

  it('ADD_PARTICIPANT appends a participant and auto-assigns singlePayerId when unset', () => {
    const state = baseState({ items: [{ id: 'i1', name: 'Taco', price: '5', assignedTo: null }] })
    const next = reducer(state, { type: 'ADD_PARTICIPANT', name: 'Alice' })
    expect(next.participants.length).toEqual(1)
    expect(next.participants[0].name).toEqual('Alice')
    expect(next.singlePayerId).toEqual(next.participants[0].id)
    // ensureTrailingBlankRow: the non-blank 'i1' row gets a fresh blank row appended
    expect(next.items.length).toEqual(2)
    expect(next.items[1].name).toEqual('')
    expect(next.items[1].price).toEqual('')
  })

  it('ADD_PARTICIPANT keeps the existing singlePayerId when already set', () => {
    const state = baseState({ participants: [p1], singlePayerId: 'p1' })
    const next = reducer(state, { type: 'ADD_PARTICIPANT', name: 'Bob' })
    expect(next.singlePayerId).toEqual('p1')
  })

  it('REMOVE_PARTICIPANT drops the participant, clears their assignments and paid amount, and falls back singlePayerId', () => {
    const state = baseState({
      participants: [p1, p2],
      items: [{ id: 'i1', name: 'Taco', price: '5', assignedTo: ['p1', 'p2'] }],
      amountPaid: { p1: '5', p2: '5' },
      singlePayerId: 'p1',
    })
    const next = reducer(state, { type: 'REMOVE_PARTICIPANT', id: 'p1' })
    expect(next.participants).toEqual([p2])
    expect(next.items[0].assignedTo).toEqual(['p2'])
    expect(next.amountPaid).toEqual({ p2: '5' })
    expect(next.singlePayerId).toEqual('p2')
  })

  it('REMOVE_PARTICIPANT falls back to an empty singlePayerId when no participants remain', () => {
    const state = baseState({ participants: [p1], singlePayerId: 'p1' })
    const next = reducer(state, { type: 'REMOVE_PARTICIPANT', id: 'p1' })
    expect(next.singlePayerId).toEqual('')
  })

  it('REMOVE_PARTICIPANT leaves assignedTo: null (all participants) items untouched', () => {
    const state = baseState({
      participants: [p1],
      items: [{ id: 'i1', name: 'Taco', price: '5', assignedTo: null }],
    })
    const next = reducer(state, { type: 'REMOVE_PARTICIPANT', id: 'p1' })
    expect(next.items[0].assignedTo).toEqual(null)
  })

  it('RENAME_PARTICIPANT updates only the matching participant', () => {
    const state = baseState({ participants: [p1, p2] })
    const next = reducer(state, { type: 'RENAME_PARTICIPANT', id: 'p1', name: 'Alicia' })
    expect(next.participants).toEqual([{ id: 'p1', name: 'Alicia' }, p2])
  })

  it('UPDATE_ITEM replaces an existing item by id', () => {
    const state = baseState({ items: [{ id: 'i1', name: 'Taco', price: '5', assignedTo: null }] })
    const updated = { id: 'i1', name: 'Burrito', price: '8', assignedTo: null }
    const next = reducer(state, { type: 'UPDATE_ITEM', item: updated })
    expect(next.items[0]).toEqual(updated)
  })

  it('UPDATE_ITEM appends when the item id is new', () => {
    const state = baseState({ items: [] })
    const newItem = { id: 'i2', name: 'Soda', price: '2', assignedTo: null }
    const next = reducer(state, { type: 'UPDATE_ITEM', item: newItem })
    expect(next.items[0]).toEqual(newItem)
  })

  it('UPDATE_ITEM ensures a trailing blank row', () => {
    const state = baseState({ items: [] })
    const next = reducer(state, {
      type: 'UPDATE_ITEM',
      item: { id: 'i1', name: 'Taco', price: '5', assignedTo: null },
    })
    expect(next.items.length).toEqual(2)
    expect(next.items[1].name).toEqual('')
    expect(next.items[1].price).toEqual('')
  })

  it('REMOVE_ITEM removes the item and appends a trailing blank row', () => {
    const state = baseState({
      items: [
        { id: 'i1', name: 'Taco', price: '5', assignedTo: null },
        { id: 'i2', name: 'Soda', price: '2', assignedTo: null },
      ],
    })
    const next = reducer(state, { type: 'REMOVE_ITEM', id: 'i1' })
    expect(next.items.length).toEqual(2)
    expect(next.items[0].id).toEqual('i2')
    expect(next.items[1].name).toEqual('')
  })

  it('REMOVE_ITEM does not add another blank row when one already trails', () => {
    const state = baseState({
      items: [
        { id: 'i1', name: 'Taco', price: '5', assignedTo: null },
        { id: 'i2', name: 'Soda', price: '2', assignedTo: null },
        { id: 'i3', name: '', price: '', assignedTo: null },
      ],
    })
    const next = reducer(state, { type: 'REMOVE_ITEM', id: 'i2' })
    expect(next.items).toEqual([
      { id: 'i1', name: 'Taco', price: '5', assignedTo: null },
      { id: 'i3', name: '', price: '', assignedTo: null },
    ])
  })

  it('SET_TAX sets the tax value', () => {
    const next = reducer(baseState(), { type: 'SET_TAX', value: '8%' })
    expect(next.tax).toEqual('8%')
  })

  it('SET_TIP sets the tip value', () => {
    const next = reducer(baseState(), { type: 'SET_TIP', value: '18%' })
    expect(next.tip).toEqual('18%')
  })

  it('SET_TIP_BASE sets the tip base', () => {
    const next = reducer(baseState(), { type: 'SET_TIP_BASE', base: 'post-tax' })
    expect(next.tipBase).toEqual('post-tax')
  })

  it('SET_TIP_DISCOUNT_BASE sets the tip discount base', () => {
    const next = reducer(baseState(), { type: 'SET_TIP_DISCOUNT_BASE', base: 'post-discount' })
    expect(next.tipDiscountBase).toEqual('post-discount')
  })

  it('SET_TIP_FEE_BASE sets the tip fee base', () => {
    const next = reducer(baseState(), { type: 'SET_TIP_FEE_BASE', base: 'post-fee' })
    expect(next.tipFeeBase).toEqual('post-fee')
  })

  it('ADD_FEE appends a blank fee with a pre-tax base', () => {
    const next = reducer(baseState({ additionalFees: [] }), { type: 'ADD_FEE', id: 'f-new' })
    expect(next.additionalFees).toEqual([{ id: 'f-new', name: '', amount: '', base: 'pre-tax' }])
  })

  it('ADD_FEE with discount appends a blank discount that keeps its sign', () => {
    const next = reducer(baseState({ additionalFees: [] }), { type: 'ADD_FEE', id: 'f-new', discount: true })
    expect(next.additionalFees).toEqual([{ id: 'f-new', name: '', amount: '-', base: 'pre-tax' }])
  })

  it('UPDATE_FEE replaces the matching fee', () => {
    const fee1 = { id: 'f1', name: 'Service', amount: '2', base: 'pre-tax' as const }
    const updated = { ...fee1, amount: '3' }
    const next = reducer(baseState({ additionalFees: [fee1] }), { type: 'UPDATE_FEE', fee: updated })
    expect(next.additionalFees).toEqual([updated])
  })

  it('REMOVE_FEE removes the matching fee', () => {
    const fee1 = { id: 'f1', name: 'Service', amount: '2', base: 'pre-tax' as const }
    const next = reducer(baseState({ additionalFees: [fee1] }), { type: 'REMOVE_FEE', id: 'f1' })
    expect(next.additionalFees).toEqual([])
  })

  it('SET_PAYER_MODE sets the payer mode', () => {
    const next = reducer(baseState(), { type: 'SET_PAYER_MODE', mode: 'multiple' })
    expect(next.payerMode).toEqual('multiple')
  })

  it('SET_SINGLE_PAYER sets the single payer id', () => {
    const next = reducer(baseState({ participants: [p1] }), { type: 'SET_SINGLE_PAYER', id: 'p1' })
    expect(next.singlePayerId).toEqual('p1')
  })

  it('SET_AMOUNT_PAID sets one participant\'s paid amount without touching others', () => {
    const state = baseState({ participants: [p1, p2], amountPaid: { p2: '5' } })
    const next = reducer(state, { type: 'SET_AMOUNT_PAID', participantId: 'p1', value: '10' })
    expect(next.amountPaid).toEqual({ p1: '10', p2: '5' })
  })

  it('REORDER_ITEMS moves an item from one index to another', () => {
    const state = baseState({
      items: [
        { id: 'i1', name: 'A', price: '1', assignedTo: null },
        { id: 'i2', name: 'B', price: '2', assignedTo: null },
        { id: 'i3', name: 'C', price: '3', assignedTo: null },
      ],
    })
    const next = reducer(state, { type: 'REORDER_ITEMS', fromIndex: 0, toIndex: 2 })
    // ensureTrailingBlankRow appends a fresh blank row since the new last item ('i1') isn't blank
    expect(next.items.map(i => i.id).slice(0, 3)).toEqual(['i2', 'i3', 'i1'])
    expect(next.items[3].name).toEqual('')
    expect(next.items[3].price).toEqual('')
  })

  it('REORDER_PARTICIPANTS moves a participant and keeps everything keyed by id', () => {
    const p3 = { id: 'p3', name: 'Chris' }
    const state = baseState({
      participants: [p1, p2, p3],
      singlePayerId: 'p1',
      amountPaid: { p2: '5' },
    })
    const next = reducer(state, { type: 'REORDER_PARTICIPANTS', fromIndex: 0, toIndex: 2 })
    expect(next.participants).toEqual([p2, p3, p1])
    expect(next.singlePayerId).toBe('p1')
    expect(next.amountPaid).toEqual({ p2: '5' })
    expect(next.items).toBe(state.items)
  })

  it('REORDER_PARTICIPANTS ignores a move to the same place or out of range', () => {
    const state = baseState({ participants: [p1, p2] })
    expect(reducer(state, { type: 'REORDER_PARTICIPANTS', fromIndex: 1, toIndex: 1 })).toBe(state)
    expect(reducer(state, { type: 'REORDER_PARTICIPANTS', fromIndex: 0, toIndex: 2 })).toBe(state)
    expect(reducer(state, { type: 'REORDER_PARTICIPANTS', fromIndex: -1, toIndex: 0 })).toBe(state)
  })
})

describe('useBillSplit (hook)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('initial state matches DEFAULT_STATE', () => {
    const { result } = renderHook(() => useBillSplit())
    expect(result.current.state).toEqual(DEFAULT_STATE)
    expect(result.current.saveFailed).toBe(false)
    expect(result.current.isPersisted).toBe(true)
  })

  it('dispatches through the reducer and re-renders with updated state', () => {
    const { result } = renderHook(() => useBillSplit())
    act(() => {
      result.current.addParticipant('Alice')
    })
    expect(result.current.state.participants.length).toEqual(1)
    expect(result.current.state.participants[0].name).toEqual('Alice')
  })

  it('reorderParticipants changes the saved participant order', () => {
    const { result } = renderHook(() => useBillSplit())
    act(() => {
      result.current.addParticipant('Alice')
      result.current.addParticipant('Bob')
      result.current.addParticipant('Chris')
    })
    act(() => {
      result.current.reorderParticipants(2, 0)
    })
    expect(result.current.state.participants.map(p => p.name)).toEqual(['Chris', 'Alice', 'Bob'])
    const parsed = JSON.parse(localStorage.getItem(`bill-split:v${CURRENT_BILL_VERSION}`)!)
    expect(parsed.participants.map((p: { name: string }) => p.name)).toEqual(['Chris', 'Alice', 'Bob'])
  })

  it('persists state to localStorage on every change', () => {
    const { result } = renderHook(() => useBillSplit())
    act(() => {
      result.current.addParticipant('Alice')
    })
    const stored = localStorage.getItem(`bill-split:v${CURRENT_BILL_VERSION}`)
    expect(stored).not.toBeNull()
    const parsed = JSON.parse(stored!)
    expect(parsed.participants[0].name).toEqual('Alice')
  })

  it('sets saveFailed when persistence throws, and dismissSaveWarning clears it', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError')
    })
    const { result } = renderHook(() => useBillSplit())
    expect(result.current.saveFailed).toBe(true)
    setItemSpy.mockRestore()

    act(() => {
      result.current.dismissSaveWarning()
    })
    expect(result.current.saveFailed).toBe(false)
  })

  it('keeps isPersisted false after the warning is dismissed while saves still fail', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError')
    })
    const { result } = renderHook(() => useBillSplit())
    expect(result.current.isPersisted).toBe(false)

    act(() => {
      result.current.dismissSaveWarning()
    })
    expect(result.current.isPersisted).toBe(false)

    setItemSpy.mockRestore()
    act(() => {
      result.current.addParticipant('Alice')
    })
    expect(result.current.isPersisted).toBe(true)
  })
})

describe('isBillBlank', () => {
  it('is true for a new bill', () => {
    expect(isBillBlank(DEFAULT_STATE)).toBe(true)
  })

  it('ignores payer and tip options, which only matter once there is a bill', () => {
    expect(isBillBlank({ ...DEFAULT_STATE, tipBase: 'post-tax', payerMode: 'multiple' })).toBe(true)
  })

  it.each([
    ['a name', { name: 'Dinner' }],
    ['a participant', { participants: [{ id: 'a', name: 'Alice' }] }],
    ['an item', { items: [{ id: 'i', name: '', price: '4', assignedTo: null }] }],
    ['tax', { tax: '8%' }],
    ['tip', { tip: '2' }],
    ['a fee', { additionalFees: [{ id: 'f', name: '', amount: '', base: 'pre-tax' as const }] }],
  ])('is false with %s', (_, overrides) => {
    expect(isBillBlank({ ...DEFAULT_STATE, ...overrides })).toBe(false)
  })
})
