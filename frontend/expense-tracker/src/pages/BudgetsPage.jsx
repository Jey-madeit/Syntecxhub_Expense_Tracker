import { useCallback, useEffect, useMemo, useState } from 'react'
import { PiggyBank } from 'lucide-react'
import ConfirmationDialog from '../components/ConfirmationDialog.jsx'
import CategoryBreakdown from '../components/CategoryBreakdown.jsx'
import {
  createBudget,
  getBudgets,
  getUsers,
  removeBudget,
  updateBudget,
} from '../data/api.js'
import { categories, currency, getLocalMonthString } from '../data/finance.js'
import './BudgetsPage.css'

function currentMonth() {
  return getLocalMonthString()
}

function emptyForm(userId) {
  return {
    category: categories[0],
    month: currentMonth(),
    limit: '',
    ownerId: userId,
  }
}

function BudgetsPage({ transactions, currentUser, transactionsLoading, loadError }) {
  const [budgets, setBudgets] = useState([])
  const [users, setUsers] = useState([])
  const [formData, setFormData] = useState(() => emptyForm(currentUser.id))
  const [editingBudgetId, setEditingBudgetId] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true

    async function loadBudgetData() {
      try {
        const [loadedBudgets, loadedUsers] = await Promise.all([
          getBudgets(),
          currentUser.role === 'admin' ? getUsers() : Promise.resolve([]),
        ])
        if (active) {
          setBudgets(loadedBudgets)
          setUsers(loadedUsers)
          setError('')
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message)
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    loadBudgetData()
    return () => {
      active = false
    }
  }, [currentUser.id, currentUser.role])

  const spendingByMonthAndCategory = useMemo(
    () =>
      transactions.reduce((totals, transaction) => {
        if (transaction.type === 'expense') {
          const key = `${transaction.date.slice(0, 7)}:${transaction.category}`
          totals[key] = (totals[key] || 0) + transaction.amount
        }
        return totals
      }, {}),
    [transactions],
  )

  const selectedMonth = currentMonth()
  const spendingUnavailable = transactionsLoading || Boolean(loadError)
  const currentMonthBudgets = useMemo(
    () => budgets.filter((budget) =>
      budget.month === selectedMonth && budget.userId === currentUser.id
    ),
    [budgets, currentUser.id, selectedMonth],
  )
  const currentMonthSpent = useMemo(
    () =>
      Object.entries(spendingByMonthAndCategory)
        .filter(([key]) => key.startsWith(`${selectedMonth}:`))
        .reduce((total, [, amount]) => total + amount, 0),
    [selectedMonth, spendingByMonthAndCategory],
  )
  const plannedAmount = currentMonthBudgets.reduce(
    (total, budget) => total + budget.limit,
    0,
  )
  const currentMonthCategoryTotals = useMemo(
    () =>
      Object.entries(spendingByMonthAndCategory)
        .filter(([key]) => key.startsWith(`${selectedMonth}:`))
        .map(([key, amount]) => [key.slice(selectedMonth.length + 1), amount])
        .sort(([, first], [, second]) => second - first),
    [selectedMonth, spendingByMonthAndCategory],
  )

  const resetForm = useCallback(() => {
    setFormData(emptyForm(currentUser.id))
    setEditingBudgetId(null)
  }, [currentUser.id])

  const updateForm = useCallback((event) => {
    const { name, value } = event.target
    setFormData((current) => ({ ...current, [name]: value }))
  }, [])

  function requestSave(event) {
    event.preventDefault()
    const budget = {
      category: formData.category,
      month: formData.month,
      limit: Number(formData.limit),
      ...(currentUser.role === 'admin' ? { ownerId: formData.ownerId } : {}),
    }
    setNotice('')
    setError('')
    setPendingAction({
      type: editingBudgetId ? 'update' : 'create',
      budget,
      budgetId: editingBudgetId,
    })
  }

  const startEditing = useCallback((budget) => {
    setError('')
    setNotice('')
    setEditingBudgetId(budget.id)
    setFormData({
      category: budget.category,
      month: budget.month,
      limit: `${budget.limit}`,
      ownerId: budget.userId,
    })
  }, [])

  const requestDelete = useCallback((budget) => {
    setError('')
    setNotice('')
    setPendingAction({ type: 'delete', budget })
  }, [])

  const confirmAction = useCallback(async () => {
    if (!pendingAction) {
      return
    }

    setIsSaving(true)
    setError('')
    try {
      if (pendingAction.type === 'delete') {
        await removeBudget(pendingAction.budget.id)
        setBudgets((current) =>
          current.filter((budget) => budget.id !== pendingAction.budget.id),
        )
        setNotice('Budget deleted.')
      } else if (pendingAction.type === 'update') {
        const updated = await updateBudget(pendingAction.budgetId, pendingAction.budget)
        setBudgets((current) =>
          current.map((budget) => budget.id === updated.id ? updated : budget),
        )
        resetForm()
        setNotice('Budget updated.')
      } else {
        const created = await createBudget(pendingAction.budget)
        setBudgets((current) => [created, ...current])
        resetForm()
        setNotice('Budget created.')
      }
      setPendingAction(null)
      return true
    } catch (requestError) {
      setError(requestError.message)
      return false
    } finally {
      setIsSaving(false)
    }
  }, [pendingAction, resetForm])

  const cancelAction = useCallback(() => setPendingAction(null), [])

  const dialogTitle = pendingAction?.type === 'delete'
    ? 'Delete this budget?'
    : pendingAction?.type === 'update'
      ? 'Update this budget?'
      : 'Create this budget?'
  const dialogMessage = pendingAction?.type === 'delete'
    ? `The ${pendingAction.budget.category} budget for ${pendingAction.budget.month} will be permanently removed.`
    : `${pendingAction?.type === 'update' ? 'Save changes to' : 'Create'} the ${pendingAction?.budget.category} budget for ${pendingAction?.budget.month} at ${currency.format(pendingAction?.budget.limit || 0)}?`

  return (
    <div className="page-view budgets-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">PLAN WITH CONFIDENCE</p>
          <h1>Your monthly budgets.</h1>
          <p className="page-subtitle">Create category budgets and track your monthly limits.</p>
        </div>
      </section>

      {error && <p className="budget-feedback error" role="alert">{error}</p>}
      {notice && <p className="budget-feedback success" role="status">{notice}</p>}

      <section className="budget-overview-grid">
        <article className="budget-card" aria-label="Current month budget summary">
          <div className="budget-heading">
            <div>
              <span className="card-kicker">CURRENT MONTH</span>
              <h2>Budget overview</h2>
            </div>
            <span className="budget-icon" aria-hidden="true"><PiggyBank size={18} /></span>
          </div>
          <p className="budget-amount">
            {spendingUnavailable ? '—' : currency.format(currentMonthSpent)}
            {' '}
            <span>{spendingUnavailable ? 'spending unavailable' : 'spent this month'}</span>
          </p>
          <div className="budget-foot">
            <span>{currentMonthBudgets.length} budgets</span>
            <strong>
              {spendingUnavailable
                ? 'Spending unavailable'
                : `${currency.format(Math.max(plannedAmount - currentMonthSpent, 0))} remaining`}
            </strong>
          </div>
        </article>
        <article className="budget-summary-card">
          <span className="card-kicker">PLANNED THIS MONTH</span>
          <strong>{currency.format(plannedAmount)}</strong>
          <p>Across {currentMonthBudgets.length} category budgets.</p>
          <div className="budget-summary-foot">
            <span>Signed in as</span>
            <b>{currentUser.role === 'admin' ? 'Admin' : 'User'}</b>
          </div>
        </article>
      </section>

      <section className="budget-form-panel panel">
        <div className="panel-heading">
          <div>
            <h2>{editingBudgetId ? 'Edit budget' : 'Create a budget'}</h2>
            <p>Choose a category, month, and spending limit.</p>
          </div>
          {editingBudgetId && (
            <button className="text-button" onClick={resetForm} type="button">Cancel edit</button>
          )}
        </div>
        <form className="budget-form" onSubmit={requestSave}>
          <label>
            Category
            <select name="category" value={formData.category} onChange={updateForm}>
              {categories.filter((category) => category !== 'Income').map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            Month
            <input name="month" type="month" value={formData.month} onChange={updateForm} required />
          </label>
          <label>
            Spending limit
            <span className="amount-input">
              <span>{currency.resolvedOptions().currency}</span>
              <input
                name="limit"
                type="number"
                value={formData.limit}
                onChange={updateForm}
                placeholder="0.00"
                min="0.01"
                max="10000000"
                step="0.01"
                required
              />
            </span>
          </label>
          {currentUser.role === 'admin' && (
            <label>
              Budget owner
              <select name="ownerId" value={formData.ownerId} onChange={updateForm}>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.role})
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="submit-button" type="submit">
            {editingBudgetId ? 'Review changes' : 'Review budget'} <span aria-hidden="true">＋</span>
          </button>
        </form>
      </section>

      <section className="budget-categories-section">
        <div className="section-title">
          <div>
            <h2>{currentUser.role === 'admin' ? 'All budgets' : 'Your budgets'}</h2>
            <p>
              {currentUser.role === 'admin'
                ? 'Admin access can manage budgets for every account.'
                : 'You can manage only the budgets on your account.'}
            </p>
          </div>
          <span className="section-count">{budgets.length} budgets</span>
        </div>

        {isLoading ? (
          <p className="budget-empty">Loading budgets…</p>
        ) : budgets.length ? (
          <div className="category-budget-grid">
            {budgets.map((budget) => {
              const spendingAvailable =
                budget.userId === currentUser.id && !spendingUnavailable
              const spent = spendingAvailable
                ? spendingByMonthAndCategory[`${budget.month}:${budget.category}`] || 0
                : null
              const percent = spendingAvailable
                ? Math.min((spent / budget.limit) * 100, 100)
                : 0
              const overBudget = spendingAvailable && spent > budget.limit
              return (
                <article className="category-budget-card" key={budget.id}>
                  <div className="category-budget-heading">
                    <strong>{budget.category}</strong>
                    <span className={overBudget ? 'budget-status over' : 'budget-status'}>
                      {!spendingAvailable ? 'Spending unavailable' : overBudget ? 'Over limit' : 'On track'}
                    </span>
                  </div>
                  <p className="category-budget-month">{budget.month}</p>
                  <p className="category-budget-amount">
                    <strong>{spendingAvailable ? currency.format(spent) : '—'}</strong>
                    <span>of {currency.format(budget.limit)}</span>
                  </p>
                  {spendingAvailable ? (
                    <>
                      <div className="category-budget-track">
                        <span className={overBudget ? 'over' : ''} style={{ width: `${percent}%` }} />
                      </div>
                      <p className="category-budget-remaining">
                        {overBudget
                          ? `${currency.format(spent - budget.limit)} over budget`
                          : `${currency.format(budget.limit - spent)} remaining`}
                      </p>
                    </>
                  ) : (
                    <p className="category-budget-remaining">
                      {spendingUnavailable
                        ? 'Spending data is unavailable; retry loading.'
                        : 'Only the budget owner can view spending.'}
                    </p>
                  )}
                  {currentUser.role === 'admin' && (
                    <p className="budget-owner">{budget.ownerName} · {budget.ownerEmail}</p>
                  )}
                  <div className="budget-card-actions">
                    <button className="text-button" onClick={() => startEditing(budget)} type="button">
                      Edit
                    </button>
                    <button className="budget-delete-button" onClick={() => requestDelete(budget)} type="button">
                      Delete
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <p className="budget-empty">No budgets yet. Create one above to get started.</p>
        )}
      </section>

      <section className="panel budget-breakdown-panel">
        <div className="panel-heading">
          <div>
            <h2>Spending breakdown</h2>
            <p>Recorded transaction spending for the current month.</p>
          </div>
        </div>
        <CategoryBreakdown
          categoryTotals={currentMonthCategoryTotals}
          expenses={currentMonthSpent}
          emptyMessage={spendingUnavailable
            ? 'Spending data is unavailable right now.'
            : 'Add an expense to see your spending breakdown.'}
        />
      </section>

      {pendingAction && (
        <ConfirmationDialog
          title={dialogTitle}
          message={dialogMessage}
          confirmLabel={pendingAction.type === 'delete' ? 'Delete budget' : 'Confirm budget'}
          variant={pendingAction.type === 'delete' ? 'danger' : 'default'}
          isBusy={isSaving}
          onConfirm={confirmAction}
          onCancel={cancelAction}
        />
      )}
    </div>
  )
}

export default BudgetsPage
