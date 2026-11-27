import { useCallback, useRef, useState } from 'react'
import ConfirmationDialog from './ConfirmationDialog.jsx'
import { categories, currency, getLocalDateString } from '../data/finance.js'

function TransactionForm({ onAddTransaction }) {
  const [pendingTransaction, setPendingTransaction] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    category: categories[0],
    date: getLocalDateString(),
    type: 'expense',
  })
  const descriptionInputRef = useRef(null)

  const updateForm = useCallback((event) => {
    const { name, value } = event.target
    setFormData((current) => ({ ...current, [name]: value }))
  }, [])

  const submitForm = useCallback((event) => {
    event.preventDefault()
    if (pendingTransaction || isSaving) {
      return
    }
    const amount = Number(formData.amount)
    if (!formData.description.trim() || !Number.isFinite(amount) || amount <= 0) {
      return
    }

    setPendingTransaction({
      description: formData.description.trim(),
      amount,
      category: formData.type === 'income' ? 'Income' : formData.category,
      date: formData.date,
      type: formData.type,
    })
    setError('')
  }, [formData, isSaving, pendingTransaction])

  const cancelAdd = useCallback(() => setPendingTransaction(null), [])

  const confirmAdd = useCallback(async () => {
    if (!pendingTransaction || isSaving) {
      return
    }
    setIsSaving(true)
    setError('')
    try {
      await onAddTransaction(pendingTransaction)
      setPendingTransaction(null)
      setFormData((current) => ({ ...current, description: '', amount: '' }))
      descriptionInputRef.current?.focus()
      return true
    } catch (requestError) {
      setError(`Could not save this transaction: ${requestError.message}`)
      return false
    } finally {
      setIsSaving(false)
    }
  }, [isSaving, onAddTransaction, pendingTransaction])

  return (
    <section className="panel add-panel" aria-labelledby="add-heading">
      <div className="panel-heading">
        <div>
          <h2 id="add-heading">Add a transaction</h2>
          <p>Keep your finances up to date.</p>
        </div>
        <span className="add-badge" aria-hidden="true">＋</span>
      </div>
      <form className="transaction-form" onSubmit={submitForm}>
        <label>
          Description
          <input
            ref={descriptionInputRef}
            name="description"
            value={formData.description}
            onChange={updateForm}
            placeholder="e.g. Coffee with friends"
            required
            maxLength="60"
          />
        </label>
        <label>
          Amount
          <span className="amount-input">
            <span>{currency.resolvedOptions().currency}</span>
            <input
              name="amount"
              type="number"
              value={formData.amount}
              onChange={updateForm}
              placeholder="0.00"
              min="0.01"
              step="0.01"
              required
            />
          </span>
        </label>
        <label>
          Category
          <select name="category" value={formData.category} onChange={updateForm}>
            {categories.filter((category) => category !== 'Income').map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input name="date" type="date" value={formData.date} onChange={updateForm} required />
        </label>
        <label>
          Type
          <select name="type" value={formData.type} onChange={updateForm}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </label>
        <button className="submit-button" type="submit">
          Add transaction <span aria-hidden="true">＋</span>
        </button>
      </form>
      {pendingTransaction && (
        <ConfirmationDialog
          title="Confirm this transaction"
          message={`Add ${currency.format(pendingTransaction.amount)} for “${pendingTransaction.description}”?`}
          confirmLabel="Confirm addition"
          isBusy={isSaving}
          errorMessage={error}
          onConfirm={confirmAdd}
          onCancel={cancelAdd}
        />
      )}
    </section>
  )
}

export default TransactionForm
