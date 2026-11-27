import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import TransactionForm from '../components/TransactionForm.jsx'
import TransactionTable from '../components/TransactionTable.jsx'
import './TransactionsPage.css'

function TransactionsPage({
  transactions,
  isLoading,
  loadError,
  onAddTransaction,
  onDeleteTransaction,
}) {
  const [searchTerm, setSearchTerm] = useState('')
  const [activeFilter, setActiveFilter] = useState('all')

  const filteredTransactions = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()

    return [...transactions]
      .filter((transaction) => {
        const matchesFilter =
          activeFilter === 'all' || transaction.type === activeFilter
        const matchesSearch =
          !query ||
          transaction.description.toLowerCase().includes(query) ||
          transaction.category.toLowerCase().includes(query)
        return matchesFilter && matchesSearch
      })
      .sort((first, second) => second.date.localeCompare(first.date))
  }, [activeFilter, searchTerm, transactions])

  return (
    <div className="page-view transactions-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">YOUR ACTIVITY</p>
          <h1>All transactions.</h1>
          <p className="page-subtitle">Search and review every bit of money in and out.</p>
        </div>
      </section>

      <section className="panel transactions-page-panel" aria-labelledby="transactions-heading">
        <div className="panel-heading">
          <div>
            <h2 id="transactions-heading">Transaction history</h2>
            <p>{filteredTransactions.length} transactions found</p>
          </div>
        </div>
        <div className="transaction-toolbar">
          <label className="search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search transactions"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              aria-label="Search transactions"
            />
          </label>
          <div className="filter-tabs" aria-label="Filter transactions">
            {['all', 'expense', 'income'].map((filter) => (
              <button
                key={filter}
                className={activeFilter === filter ? 'filter-tab selected' : 'filter-tab'}
                onClick={() => setActiveFilter(filter)}
                type="button"
              >
                {filter === 'all' ? 'All' : filter === 'expense' ? 'Expenses' : 'Income'}
              </button>
            ))}
          </div>
        </div>
        <TransactionTable
          transactions={filteredTransactions}
          isLoading={isLoading}
          onDeleteTransaction={onDeleteTransaction}
          emptyMessage={
            loadError
              ? 'Transactions are unavailable right now.'
              : transactions.length
                ? 'No transactions match your search or filter.'
                : 'No transactions recorded yet.'
          }
        />
      </section>

      <TransactionForm onAddTransaction={onAddTransaction} />
    </div>
  )
}

export default TransactionsPage
