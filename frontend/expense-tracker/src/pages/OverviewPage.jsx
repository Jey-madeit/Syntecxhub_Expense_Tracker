import { useMemo } from 'react'
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CircleDollarSign,
  Ellipsis,
  PiggyBank,
  Sparkles,
  TrendingUp,
  WalletCards,
} from 'lucide-react'
import CategoryBreakdown from '../components/CategoryBreakdown.jsx'
import TransactionForm from '../components/TransactionForm.jsx'
import TransactionTable from '../components/TransactionTable.jsx'
import { currency } from '../data/finance.js'
import './OverviewPage.css'

function OverviewPage({
  income,
  expenses,
  transactions,
  monthTransactions,
  categoryTotals,
  loadError,
  isLoading,
  onAddTransaction,
  onDeleteTransaction,
  onNavigate,
}) {
  const recentTransactions = useMemo(
    () => [...transactions]
      .sort((first, second) => second.date.localeCompare(first.date))
      .slice(0, 5),
    [transactions],
  )
  const expenseCount = useMemo(
    () => monthTransactions.filter((transaction) => transaction.type === 'expense').length,
    [monthTransactions],
  )

  const savingsRate = income > 0 ? Math.round(((income - expenses) / income) * 100) : 0
  const summaryUnavailable = isLoading || Boolean(loadError)
  const currentDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date()).toUpperCase()

  return (
    <div className="page-view overview-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">{currentDate}</p>
          <h1>Your finances, at a glance.</h1>
          <p className="page-subtitle">Here’s what’s happening with your money this month.</p>
        </div>
        <a
          className="export-button"
          href="/transactions"
          onClick={(event) => onNavigate(event, '/transactions')}
        >
          <WalletCards size={17} aria-hidden="true" />
          View transactions
        </a>
      </section>

      <section className="overview-grid" aria-label="Monthly overview">
        <article className="balance-card">
          <div className="balance-card-top">
            <span className="card-kicker">NET CASH FLOW THIS MONTH</span>
            <span className="balance-icon" aria-hidden="true"><CircleDollarSign size={18} /></span>
          </div>
          <p className="balance-amount">
            {summaryUnavailable ? '—' : currency.format(income - expenses)}
          </p>
          <p className="balance-caption">
            <span>Income minus expenses recorded this month</span>
          </p>
        </article>
        <article className="budget-card">
          <div className="budget-heading">
            <div>
              <span className="card-kicker">MONTH TO DATE</span>
              <h2>Expenses tracked</h2>
            </div>
            <span className="budget-icon" aria-hidden="true"><TrendingUp size={18} /></span>
          </div>
          <p className="budget-amount">
            {summaryUnavailable
              ? '—'
              : <>{currency.format(expenses)} <span>across {expenseCount} expenses</span></>}
          </p>
          <div className="budget-note">
            <Sparkles size={14} aria-hidden="true" />
            <a href="/budgets" onClick={(event) => onNavigate(event, '/budgets')}>
              Create a category budget
            </a>
          </div>
        </article>
      </section>

      <section className="stats-grid" aria-label="Income and spending summary">
        <article className="stat-card">
          <span className="stat-icon income-icon" aria-hidden="true"><ArrowDownLeft size={18} /></span>
          <div className="stat-copy">
            <span>Total income</span>
            <strong>{summaryUnavailable ? '—' : currency.format(income)}</strong>
            <small>Recorded this month</small>
          </div>
          <span className="stat-spark income-spark" aria-hidden="true"><TrendingUp size={16} /></span>
        </article>
        <article className="stat-card">
          <span className="stat-icon expense-icon" aria-hidden="true"><ArrowUpRight size={18} /></span>
          <div className="stat-copy">
            <span>Total expenses</span>
            <strong>{summaryUnavailable ? '—' : currency.format(expenses)}</strong>
            <small>Recorded this month</small>
          </div>
          <span className="stat-spark expense-spark" aria-hidden="true"><TrendingUp size={16} /></span>
        </article>
        <article className="stat-card">
          <span className="stat-icon savings-icon" aria-hidden="true"><PiggyBank size={18} /></span>
          <div className="stat-copy">
            <span>Net savings</span>
            <strong>{summaryUnavailable ? '—' : currency.format(income - expenses)}</strong>
            <small>
              <b>{summaryUnavailable ? '—' : `${savingsRate}%`}</b> of current month income
            </small>
          </div>
          <span className="stat-spark savings-spark" aria-hidden="true"><TrendingUp size={16} /></span>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel transactions-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent transactions</h2>
              <p>A look at where your money is going.</p>
            </div>
            <a
              className="text-button"
              href="/transactions"
              onClick={(event) => onNavigate(event, '/transactions')}
            >
              See all <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>
          <TransactionTable
            transactions={recentTransactions}
            isLoading={isLoading}
            onDeleteTransaction={onDeleteTransaction}
            emptyMessage={loadError ? 'Transactions are unavailable right now.' : undefined}
          />
        </article>

        <aside className="panel side-panel">
          <div className="panel-heading">
            <div>
              <h2>Spending by category</h2>
              <p>Your biggest spending areas.</p>
            </div>
            <span className="more-button" aria-hidden="true"><Ellipsis size={17} /></span>
          </div>
          <CategoryBreakdown
            categoryTotals={categoryTotals}
            expenses={expenses}
            limit={4}
            emptyMessage={
              isLoading
                ? 'Loading spending data…'
                : loadError
                  ? 'Spending data is unavailable right now.'
                  : 'Add an expense to see your spending breakdown.'
            }
          />
          <div className="insight-card">
            <span className="insight-icon" aria-hidden="true"><Sparkles size={15} /></span>
            <div>
              <strong>{loadError ? 'Data unavailable' : 'Spending insights'}</strong>
              <p>
                {loadError
                  ? 'Reconnect to load your latest transaction data.'
                  : 'This breakdown updates as you record expenses.'}
              </p>
            </div>
          </div>
        </aside>
      </section>

      <TransactionForm onAddTransaction={onAddTransaction} />
    </div>
  )
}

export default OverviewPage
