import { useCallback, useEffect, useReducer, useState } from 'react'
import { nanoid } from 'nanoid'
import type { BillState, Item, AdditionalFee, FeesBase, PayerMode, TipDiscountBase, TipFeeBase } from '../types'
import { isItemBlank } from '../utils/items'
import { makeVersionedStore } from '../lib/versionedStore'
import { CURRENT_BILL_VERSION, OLDEST_BILL_VERSION, migrateToCurrent } from '../lib/migrations'

// ─── Default state ────────────────────────────────────────────────────────────

export const DEFAULT_STATE: BillState = {
  name: '',
  participants: [],
  items: [{ id: nanoid(), name: '', price: '', assignedTo: null }],
  tax: '',
  tip: '',
  tipBase: 'pre-tax',
  tipDiscountBase: 'pre-discount',
  tipFeeBase: 'pre-fee',
  additionalFees: [],
  payerMode: 'single',
  singlePayerId: '',
  amountPaid: {},
}

// ─── Persistence ──────────────────────────────────────────────────────────────

function isParticipant(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false
  const p = v as Record<string, unknown>
  return typeof p.id === 'string' && typeof p.name === 'string'
}

function isItem(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false
  const item = v as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.price === 'string' &&
    (item.assignedTo === null ||
      (Array.isArray(item.assignedTo) && (item.assignedTo as unknown[]).every(id => typeof id === 'string'))) &&
    (item.taxable === undefined || typeof item.taxable === 'boolean')
  )
}

function isAdditionalFee(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false
  const fee = v as Record<string, unknown>
  return (
    typeof fee.id === 'string' &&
    typeof fee.name === 'string' &&
    typeof fee.amount === 'string' &&
    (fee.base === 'pre-tax' || fee.base === 'post-tax')
  )
}

// Checks a bill at the current schema version. Older bills are upgraded by
// the steps in src/lib/migrations/ before they reach this check.
export function isBillState(v: unknown): v is BillState {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.name === 'string' &&
    Array.isArray(s.participants) &&
    s.participants.every(isParticipant) &&
    Array.isArray(s.items) &&
    s.items.every(isItem) &&
    typeof s.tax === 'string' &&
    typeof s.tip === 'string' &&
    (s.tipBase === 'pre-tax' || s.tipBase === 'post-tax') &&
    (s.tipDiscountBase === 'pre-discount' || s.tipDiscountBase === 'post-discount') &&
    (s.tipFeeBase === 'pre-fee' || s.tipFeeBase === 'post-fee') &&
    Array.isArray(s.additionalFees) &&
    s.additionalFees.every(isAdditionalFee) &&
    (s.payerMode === 'single' || s.payerMode === 'multiple') &&
    typeof s.singlePayerId === 'string' &&
    typeof s.amountPaid === 'object' && s.amountPaid !== null && !Array.isArray(s.amountPaid)
  )
}

const storageKey = (version: number) => `bill-split:v${version}`

// Older bills live under the key for their version, newest first. Only
// versions the app still reads are checked; anything older is left alone.
const legacyKeys = Array.from(
  { length: CURRENT_BILL_VERSION - OLDEST_BILL_VERSION },
  (_, i): [string, number] => [storageKey(CURRENT_BILL_VERSION - 1 - i), CURRENT_BILL_VERSION - 1 - i],
)

const billStore = makeVersionedStore<BillState>(
  storageKey(CURRENT_BILL_VERSION),
  legacyKeys,
  DEFAULT_STATE,
  isBillState,
  migrateToCurrent,
)

/**
 * Upgrade a bill saved by an older version of the app. Must finish before the
 * first render (see makeVersionedStore). Rejects with MigrationLoadError if
 * the upgrade code couldn't be fetched.
 */
export function prepareBillStore(): Promise<void> {
  return billStore.migrate()
}

function loadState(): BillState {
  // Ensure the trailing blank row always exists after a restore
  return ensureTrailingBlankRow(billStore.load())
}

/**
 * True when the bill has nothing a person typed in, so replacing it loses
 * nothing. The payer and tip options don't count: they only matter once
 * there are people and items.
 */
export function isBillBlank(state: BillState): boolean {
  return (
    state.name.trim() === '' &&
    state.participants.length === 0 &&
    state.items.every(isItemBlank) &&
    state.tax.trim() === '' &&
    state.tip.trim() === '' &&
    state.additionalFees.length === 0
  )
}

/** True when Clear items would change something: an item or the bill name. */
export function hasItemsToClear(state: BillState): boolean {
  return (
    state.name.trim() !== '' ||
    state.items.some(item => !isItemBlank(item))
  )
}

// ─── Reducer ──────────────────────────────────────────────────────────────────

export type Action =
  | { type: 'SET_NAME'; value: string }
  | { type: 'ADD_PARTICIPANT'; name: string }
  | { type: 'REMOVE_PARTICIPANT'; id: string }
  | { type: 'RENAME_PARTICIPANT'; id: string; name: string }
  | { type: 'UPDATE_ITEM'; item: Item }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'SET_TAX'; value: string }
  | { type: 'SET_TIP'; value: string }
  | { type: 'SET_TIP_BASE'; base: FeesBase }
  | { type: 'SET_TIP_DISCOUNT_BASE'; base: TipDiscountBase }
  | { type: 'SET_TIP_FEE_BASE'; base: TipFeeBase }
  // The caller picks the id, so it can open the new row right away.
  | { type: 'ADD_FEE'; id: string; discount?: boolean }
  | { type: 'UPDATE_FEE'; fee: AdditionalFee }
  | { type: 'REMOVE_FEE'; id: string }
  | { type: 'SET_PAYER_MODE'; mode: PayerMode }
  | { type: 'SET_SINGLE_PAYER'; id: string }
  | { type: 'SET_AMOUNT_PAID'; participantId: string; value: string }
  | { type: 'REORDER_ITEMS'; fromIndex: number; toIndex: number }
  | { type: 'REORDER_PARTICIPANTS'; fromIndex: number; toIndex: number }
  | { type: 'CLEAR_PARTICIPANTS' }
  | { type: 'CLEAR_ITEMS' }
  | { type: 'RESET' }
  | { type: 'LOAD'; state: BillState }

/**
 * The last item in the list is always a blank placeholder row.
 * When a user fills it in, a new blank row is appended below it so they can
 * keep adding items without clicking an "Add item" button.
 */
function ensureTrailingBlankRow(state: BillState): BillState {
  const items = state.items
  const last = items[items.length - 1]
  if (!last || last.name !== '' || last.price !== '') {
    return {
      ...state,
      items: [...items, { id: nanoid(), name: '', price: '', assignedTo: null }],
    }
  }
  return state
}

export function reducer(state: BillState, action: Action): BillState {
  switch (action.type) {
    case 'SET_NAME':
      return { ...state, name: action.value }

    case 'ADD_PARTICIPANT': {
      const id = nanoid()
      return ensureTrailingBlankRow({
        ...state,
        participants: [...state.participants, { id, name: action.name }],
        // Auto-select this participant as the single payer if none is set yet
        singlePayerId: state.singlePayerId || id,
      })
    }

    case 'REMOVE_PARTICIPANT': {
      const remaining = state.participants.filter(p => p.id !== action.id)
      // Remove participant from all item assignments
      const items = state.items.map(item => ({
        ...item,
        assignedTo: item.assignedTo === null ? null : item.assignedTo.filter(id => id !== action.id),
      }))
      const amountPaid = { ...state.amountPaid }
      delete amountPaid[action.id]
      return ensureTrailingBlankRow({
        ...state,
        participants: remaining,
        items,
        amountPaid,
        // If we removed the single payer, fall back to the first remaining participant
        singlePayerId:
          state.singlePayerId === action.id
            ? (remaining[0]?.id ?? '')
            : state.singlePayerId,
      })
    }

    case 'RENAME_PARTICIPANT':
      return {
        ...state,
        participants: state.participants.map(p =>
          p.id === action.id ? { ...p, name: action.name } : p,
        ),
      }

    case 'UPDATE_ITEM': {
      const exists = state.items.some(i => i.id === action.item.id)
      const items = exists
        ? state.items.map(i => (i.id === action.item.id ? action.item : i))
        : [...state.items, action.item]
      return ensureTrailingBlankRow({ ...state, items })
    }

    case 'REMOVE_ITEM':
      return ensureTrailingBlankRow({
        ...state,
        items: state.items.filter(i => i.id !== action.id),
      })

    case 'SET_TAX':
      return { ...state, tax: action.value }

    case 'SET_TIP':
      return { ...state, tip: action.value }

    case 'SET_TIP_BASE':
      return { ...state, tipBase: action.base }

    case 'SET_TIP_DISCOUNT_BASE':
      return { ...state, tipDiscountBase: action.base }

    case 'SET_TIP_FEE_BASE':
      return { ...state, tipFeeBase: action.base }

    case 'ADD_FEE':
      return {
        ...state,
        additionalFees: [
          ...state.additionalFees,
          // A blank discount holds just its sign, so it stays a discount
          // before an amount is typed.
          { id: action.id, name: '', amount: action.discount ? '-' : '', base: 'pre-tax' },
        ],
      }

    case 'UPDATE_FEE':
      return {
        ...state,
        additionalFees: state.additionalFees.map(f =>
          f.id === action.fee.id ? action.fee : f,
        ),
      }

    case 'REMOVE_FEE':
      return {
        ...state,
        additionalFees: state.additionalFees.filter(f => f.id !== action.id),
      }

    case 'SET_PAYER_MODE':
      return { ...state, payerMode: action.mode }

    case 'SET_SINGLE_PAYER':
      return { ...state, singlePayerId: action.id }

    case 'SET_AMOUNT_PAID':
      return {
        ...state,
        amountPaid: { ...state.amountPaid, [action.participantId]: action.value },
      }

    case 'REORDER_ITEMS': {
      const items = [...state.items]
      const [moved] = items.splice(action.fromIndex, 1)
      items.splice(action.toIndex, 0, moved)
      return ensureTrailingBlankRow({ ...state, items })
    }

    // The participant list's order is the one order every view and share
    // method follows: the items table's columns, the summary, the settlement,
    // the share summary and bill links.
    case 'REORDER_PARTICIPANTS': {
      const { fromIndex, toIndex } = action
      const count = state.participants.length
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= count || toIndex >= count) {
        return state
      }
      const participants = [...state.participants]
      const [moved] = participants.splice(fromIndex, 1)
      participants.splice(toIndex, 0, moved)
      return { ...state, participants }
    }

    // Removes everyone and every reference to them, so no stale ID is left
    // behind. Items go back to "everyone" rather than "no one", because an
    // explicit subset of people who no longer exist means nothing, and an
    // empty list would leave every item unassigned once people are added
    // again. The payer mode is a preference, not data, so it stays.
    case 'CLEAR_PARTICIPANTS':
      return ensureTrailingBlankRow({
        ...state,
        participants: [],
        items: state.items.map(item => ({ ...item, assignedTo: null })),
        singlePayerId: '',
        amountPaid: {},
      })

    // Starts a new bill for the same people: the item rows go, and so does
    // the bill's name, since a name describes what was bought. Tax, tip and
    // fees are separate parts of the bill with their own fields, and they stay.
    case 'CLEAR_ITEMS':
      return ensureTrailingBlankRow({ ...state, name: '', items: [] })

    case 'RESET':
      return DEFAULT_STATE

    // Replaces the whole bill, for example with one opened from a link.
    case 'LOAD':
      return ensureTrailingBlankRow(action.state)

    default:
      return state
  }
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useBillSplit() {
  const [state, dispatch] = useReducer(reducer, undefined, loadState)
  const [saveFailed, setSaveFailed] = useState(false)
  // Whether the latest save succeeded. Unlike saveFailed (which drives a
  // dismissable warning), dismissing the warning doesn't change this.
  const [isPersisted, setIsPersisted] = useState(true)

  // Persist to localStorage on every state change
  useEffect(() => {
    const ok = billStore.save(state)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaveFailed(!ok)
    setIsPersisted(ok)
  }, [state])

  const setName = useCallback((value: string) => dispatch({ type: 'SET_NAME', value }), [])
  const addParticipant = useCallback(
    (name: string) => dispatch({ type: 'ADD_PARTICIPANT', name }),
    [],
  )
  const removeParticipant = useCallback(
    (id: string) => dispatch({ type: 'REMOVE_PARTICIPANT', id }),
    [],
  )
  const renameParticipant = useCallback(
    (id: string, name: string) => dispatch({ type: 'RENAME_PARTICIPANT', id, name }),
    [],
  )
  const updateItem = useCallback(
    (item: Item) => dispatch({ type: 'UPDATE_ITEM', item }),
    [],
  )
  const removeItem = useCallback(
    (id: string) => dispatch({ type: 'REMOVE_ITEM', id }),
    [],
  )
  const setTax = useCallback((value: string) => dispatch({ type: 'SET_TAX', value }), [])
  const setTip = useCallback((value: string) => dispatch({ type: 'SET_TIP', value }), [])
  const setTipBase = useCallback(
    (base: FeesBase) => dispatch({ type: 'SET_TIP_BASE', base }),
    [],
  )
  const setTipDiscountBase = useCallback(
    (base: TipDiscountBase) => dispatch({ type: 'SET_TIP_DISCOUNT_BASE', base }),
    [],
  )
  const setTipFeeBase = useCallback(
    (base: TipFeeBase) => dispatch({ type: 'SET_TIP_FEE_BASE', base }),
    [],
  )
  // Returns the new row's id.
  const addFee = useCallback((discount = false) => {
    const id = nanoid()
    dispatch({ type: 'ADD_FEE', id, discount })
    return id
  }, [])
  const updateFee = useCallback(
    (fee: AdditionalFee) => dispatch({ type: 'UPDATE_FEE', fee }),
    [],
  )
  const removeFee = useCallback(
    (id: string) => dispatch({ type: 'REMOVE_FEE', id }),
    [],
  )
  const setPayerMode = useCallback(
    (mode: PayerMode) => dispatch({ type: 'SET_PAYER_MODE', mode }),
    [],
  )
  const setSinglePayer = useCallback(
    (id: string) => dispatch({ type: 'SET_SINGLE_PAYER', id }),
    [],
  )
  const setAmountPaid = useCallback(
    (participantId: string, value: string) =>
      dispatch({ type: 'SET_AMOUNT_PAID', participantId, value }),
    [],
  )
  const clearParticipants = useCallback(() => dispatch({ type: 'CLEAR_PARTICIPANTS' }), [])
  const clearItems = useCallback(() => dispatch({ type: 'CLEAR_ITEMS' }), [])
  const reset = useCallback(() => dispatch({ type: 'RESET' }), [])
  const load = useCallback((bill: BillState) => dispatch({ type: 'LOAD', state: bill }), [])
  const reorderItems = useCallback(
    (fromIndex: number, toIndex: number) =>
      dispatch({ type: 'REORDER_ITEMS', fromIndex, toIndex }),
    [],
  )
  const reorderParticipants = useCallback(
    (fromIndex: number, toIndex: number) =>
      dispatch({ type: 'REORDER_PARTICIPANTS', fromIndex, toIndex }),
    [],
  )
  const dismissSaveWarning = useCallback(() => setSaveFailed(false), [])

  return {
    state,
    saveFailed,
    isPersisted,
    setName,
    addParticipant,
    removeParticipant,
    renameParticipant,
    updateItem,
    removeItem,
    reorderItems,
    reorderParticipants,
    setTax,
    setTip,
    setTipBase,
    setTipDiscountBase,
    setTipFeeBase,
    addFee,
    updateFee,
    removeFee,
    setPayerMode,
    setSinglePayer,
    setAmountPaid,
    clearParticipants,
    clearItems,
    reset,
    load,
    dismissSaveWarning,
  }
}
