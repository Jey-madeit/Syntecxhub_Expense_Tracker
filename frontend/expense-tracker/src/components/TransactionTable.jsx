import { useCallback, useState } from 'react'
import {
  Armchair,
  CircleDollarSign,
  Clapperboard,
  HeartPulse,
  ReceiptText,
  ShoppingBag,
  Trash2,
  TrainFront,
  Utensils,
} from 'lucide-react'
import ConfirmationDialog from './ConfirmationDialog.jsx'
import { currency, dateFormatter } from '../data/finance.js'

const categoryIcons = {
  'Food & Dining': Utensils,
  Transport: TrainFront,
  Shopping: ShoppingBag,
  'Bills & Utilities': ReceiptText,
  Health: HeartPulse,
  Entertainment: Clapperboard,
  Income: CircleDollarSign,
  Other: Armchair,
}

function TransactionTable({
  transactions,
  isLoading,
  onDeleteTransaction,
  emptyMessage = 'No transactions recorded yet.',
}) {
  const [pendingDeletion, setPendingDeletion] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState('')
  const cancelDelete = useCallback(() => setPendingDeletion(null), [])
  const confirmDelete = useCallback(async () => {
    if (pendingDeletion && !isDeleting) {
      setIsDeleting(true)
      setError('')
      try {
        await onDeleteTransaction(pendingDeletion.id)
        setPendingDeletion(null)
        return true
      } catch (requestError) {
        setError(`Could not delete this transaction: ${requestError.message}`)
        return false
      } finally {
        setIsDeleting(false)
      }
    }
  }, [isDeleting, onDeleteTransaction, pendingDeletion])

  return (
    <div className="transaction-list">
      <div className="transaction-header">
        <span>TRANSACTION</span>
        <span>DATE</span>
        <span>AMOUNT</span>
        <span aria-hidden="true" />
      </div>
      {isLoading ? (
        <p className="list-message">Loading your transactions…</p>
      ) : transactions.length ? (
        transactions.map((transaction) => (
          <div className="transaction-row" key={transaction.id}>
            {(() => {
              const CategoryIcon = categoryIcons[transaction.category] || Armchair
              return (
                <span
                  className={`category-icon ${transaction.type === 'income' ? 'category-income' : ''}`}
                  aria-hidden="true"
                >
                  <CategoryIcon size={17} strokeWidth={2} />
                </span>
              )
            })()}
            <span className="transaction-name">
              <strong>{transaction.description}</strong>
              <small>{transaction.category}</small>
            </span>
            <span className="transaction-date">
              {dateFormatter.format(new Date(`${transaction.date}T12:00:00`))}
            </span>
            <strong className={transaction.type === 'income' ? 'transaction-amount positive' : 'transaction-amount'}>
              {transaction.type === 'income' ? '+' : '−'}{currency.format(transaction.amount)}
            </strong>
            <button
              className="delete-transaction"
              type="button"
              aria-label={`Delete ${transaction.description}`}
              onClick={() => {
                setError('')
                setPendingDeletion(transaction)
              }}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        ))
      ) : (
        <p className="list-message">{emptyMessage}</p>
      )}
      {pendingDeletion && (
        <ConfirmationDialog
          title="Delete this transaction?"
          message={`“${pendingDeletion.description}” will be permanently removed from your transaction list.`}
          confirmLabel="Delete transaction"
          variant="danger"
          isBusy={isDeleting}
          errorMessage={error}
          onConfirm={confirmDelete}
          onCancel={cancelDelete}
        />
      )}
    </div>
  )
}

export default TransactionTable
