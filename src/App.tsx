import { useMemo, useState } from 'react'
import { useBillSplit, hasItemsToClear } from './hooks/useBillSplit'
import { useAutoUpdate } from './hooks/useAutoUpdate'
import { useIncomingLink } from './hooks/useIncomingLink'
import { calculateBreakdown, calculateSettlement, parseAmount } from './utils/calculate'
import { BillNameInput } from './components/BillNameInput'
import { ParticipantSection } from './components/ParticipantSection'
import { ItemsTable } from './components/ItemsTable'
import { TaxTipSection } from './components/TaxTipSection'
import { SummarySection } from './components/SummarySection'
import { PayerSection } from './components/PayerSection'
import { SettlementSection } from './components/SettlementSection'
import { ShareSection } from './components/ShareSection'
import { ShareBillButtons } from './components/ShareBillButtons'
import { ResetModal } from './components/ResetModal'
import { BuildInfo } from './components/BuildInfo'
import { SharedBillNotice } from './components/SharedBillNotice'
import { Toast } from './components/Toast'

export function App() {
  const {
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
  } = useBillSplit()

  const {
    incoming,
    open: openIncoming,
    dismiss: dismissIncoming,
    focus,
    clearFocus,
    alreadyOpen,
    clearAlreadyOpen,
  } = useIncomingLink(state, load)

  // A reload would discard unsaved state, so only auto-update while saving works.
  useAutoUpdate({ enabled: isPersisted })

  const [showResetModal, setShowResetModal] = useState(false)

  const breakdown = useMemo(() => calculateBreakdown(state), [state])
  const transactions = useMemo(
    () => calculateSettlement(state, breakdown),
    [state, breakdown],
  )

  return (
    <div className="min-h-screen bg-gray-50">
      {incoming && (
        <SharedBillNotice incoming={incoming} onOpen={openIncoming} onDismiss={dismissIncoming} />
      )}
      {saveFailed && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 bg-amber-50 border-b border-amber-200 px-4 py-2 text-sm text-amber-800"
        >
          <span>Changes can't be saved — private browsing or storage is full.</span>
          <button
            onClick={dismissSaveWarning}
            aria-label="Dismiss"
            className="text-amber-600 hover:text-amber-800 focus:outline-none font-medium"
          >
            ×
          </button>
        </div>
      )}
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Bill Split</h1>
          <button
            onClick={() => setShowResetModal(true)}
            aria-haspopup="dialog"
            className="text-sm text-gray-400 hover:text-red-500 focus:outline-none focus:text-red-500 transition-colors px-3 py-1.5 rounded border border-transparent hover:border-red-200 focus:border-red-200 min-h-[44px]"
          >
            Reset
          </button>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
          <BillNameInput name={state.name} onChange={setName} />

          {/* Participants */}
          <ParticipantSection
            participants={state.participants}
            onAdd={addParticipant}
            onRemove={removeParticipant}
            onRename={renameParticipant}
            onReorder={reorderParticipants}
          />

          {/* Items table */}
          <ItemsTable
            participants={state.participants}
            items={state.items}
            onUpdateItem={updateItem}
            onRemoveItem={removeItem}
            onReorderItems={reorderItems}
            onReorderColumns={reorderParticipants}
            showTax={parseAmount(state.tax, 1) !== 0}
          />

          {/* Tax, tip, and additional fees */}
          {state.participants.length > 0 && (
            <div className="mt-4 border-t border-gray-100 pt-4">
              <TaxTipSection
                tax={state.tax}
                tip={state.tip}
                tipBase={state.tipBase}
                tipDiscountBase={state.tipDiscountBase}
                tipFeeBase={state.tipFeeBase}
                additionalFees={state.additionalFees}
                taxableSubtotal={breakdown.totalTaxableSubtotal}
                totalSubtotal={breakdown.totalSubtotal}
                adjustedTotalSubtotal={breakdown.adjustedTotalSubtotal}
                tipAmountBase={breakdown.tipAmountBase}
                totalTax={breakdown.totalTax}
                onSetTax={setTax}
                onSetTip={setTip}
                onSetTipBase={setTipBase}
                onSetTipDiscountBase={setTipDiscountBase}
                onSetTipFeeBase={setTipFeeBase}
                onAddFee={addFee}
                onUpdateFee={updateFee}
                onRemoveFee={removeFee}
              />
            </div>
          )}

          {/* Summary table */}
          <SummarySection
            participants={state.participants}
            additionalFees={state.additionalFees}
            state={state}
            breakdown={breakdown}
            focus={focus}
            onFocusDone={clearFocus}
          />

          {/* Payer selection */}
          <PayerSection
            participants={state.participants}
            state={state}
            breakdown={breakdown}
            onSetPayerMode={setPayerMode}
            onSetSinglePayer={setSinglePayer}
            onSetAmountPaid={setAmountPaid}
          />

          {/* Settlement */}
          <SettlementSection
            participants={state.participants}
            transactions={transactions}
          />

          {/* Share: each way of sending the bill out is a ShareButton (see #4).
              Methods that need a bill render only when there is one. */}
          <ShareSection>
            {state.participants.length > 0 && breakdown.totalSubtotal > 0
              && Number.isFinite(breakdown.totalGrandTotal) && (
              <ShareBillButtons state={state} breakdown={breakdown} transactions={transactions} />
            )}
          </ShareSection>
        </div>

        <footer className="mt-6 text-center text-xs text-gray-400">
          <BuildInfo />
        </footer>
      </div>
      <Toast
        message={alreadyOpen ? 'This bill is already open.' : null}
        seq={alreadyOpen?.seq ?? 0}
        onDone={clearAlreadyOpen}
      />
      {showResetModal && (
        <ResetModal
          hasParticipants={state.participants.length > 0}
          hasItems={hasItemsToClear(state)}
          onClearParticipants={() => { clearParticipants(); setShowResetModal(false) }}
          onClearItems={() => { clearItems(); setShowResetModal(false) }}
          onResetAll={() => { reset(); setShowResetModal(false) }}
          onCancel={() => setShowResetModal(false)}
        />
      )}
    </div>
  )
}
