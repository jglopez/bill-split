import { useMemo, useState } from 'react'
import { useBillSplit, hasItemsToClear } from './hooks/useBillSplit'
import { useAutoUpdate } from './hooks/useAutoUpdate'
import { useIncomingLink } from './hooks/useIncomingLink'
import { calculateBreakdown, calculateSettlement } from './utils/calculate'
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
    <div className="min-h-screen bg-page">
      {incoming && (
        <SharedBillNotice incoming={incoming} onOpen={openIncoming} onDismiss={dismissIncoming} />
      )}
      {saveFailed && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 bg-warning-soft border-b border-warning-line px-4 py-2 text-sm text-warning-ink-strong"
        >
          <span>Changes can't be saved — private browsing or storage is full.</span>
          <button
            onClick={dismissSaveWarning}
            aria-label="Dismiss"
            className="text-warning-ink hover:text-warning-ink-strong focus:outline-none font-medium"
          >
            ×
          </button>
        </div>
      )}
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-bold text-ink-strong">Bill Split</h1>
          <button
            onClick={() => setShowResetModal(true)}
            aria-haspopup="dialog"
            className="text-sm text-ink-muted hover:text-danger-icon focus:outline-none focus:text-danger-icon transition-colors px-3 py-1.5 rounded border border-transparent hover:border-danger-line focus:border-danger-line min-h-[44px]"
          >
            Reset
          </button>
        </div>

        <div className="bg-surface rounded-xl shadow-sm border border-line p-4 sm:p-6">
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
          />

          {/* Tax, tip, and additional fees */}
          {state.participants.length > 0 && (
            <div className="mt-4 border-t border-line-faint pt-4">
                            <TaxTipSection
                tax={state.tax}
                tip={state.tip}
                tipBase={state.tipBase}
                tipDiscountBase={state.tipDiscountBase}
                tipFeeBase={state.tipFeeBase}
                additionalFees={state.additionalFees}
                totalSubtotal={breakdown.totalSubtotal}
                adjustedTotalSubtotal={breakdown.adjustedTotalSubtotal}
                tipAmountBase={breakdown.tipAmountBase}
                taxAmountBase={breakdown.taxAmountBase}
                participantCount={state.participants.length}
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

        <footer className="mt-6 text-center text-xs text-ink-muted">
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
