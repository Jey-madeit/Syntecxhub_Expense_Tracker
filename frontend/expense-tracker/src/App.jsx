import { useCallback, useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import LoginPage from './pages/LoginPage.jsx'
import Sidebar from './components/Sidebar.jsx'
import BudgetsPage from './pages/BudgetsPage.jsx'
import OverviewPage from './pages/OverviewPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import TransactionsPage from './pages/TransactionsPage.jsx'
import {
  createTransaction,
  getCurrentUser,
  getTransactions,
  removeTransaction,
  signOut,
} from './data/api.js'
import { getLocalMonthString } from './data/finance.js'
import './App.css'

const pageTitles = {
  '/login': 'Sign in',
  '/': 'Overview',
  '/transactions': 'Transactions',
  '/budgets': 'Budgets',
  '/profile': 'Profile',
}

function App() {
  const [transactions, setTransactions] = useState([])
  const [path, setPath] = useState(window.location.pathname)
  const [currentUser, setCurrentUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [transactionRefreshKey, setTransactionRefreshKey] = useState(0)
  const currentMonth = getLocalMonthString()
  const currentMonthTransactions = useMemo(
    () => transactions.filter((transaction) => transaction.date.startsWith(currentMonth)),
    [currentMonth, transactions],
  )

  useEffect(() => {
    let active = true
    getCurrentUser()
      .then((user) => {
        if (active) {
          setCurrentUser(user)
        }
      })
      .catch((error) => {
        if (active) {
          setAuthError(`Could not connect to the authentication service: ${error.message}`)
        }
      })
      .finally(() => {
        if (active) {
          setAuthLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadTransactions() {
      if (!currentUser) {
        return
      }

      try {
        const data = await getTransactions(controller.signal)
        setTransactions(data)
        setLoadError('')
      } catch (error) {
        if (error.name !== 'AbortError') {
          setTransactions([])
          setLoadError(`Could not load transactions: ${error.message}`)
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    loadTransactions()
    return () => controller.abort()
  }, [currentUser, transactionRefreshKey])

  useEffect(() => {
    const syncPath = () => setPath(window.location.pathname)
    window.addEventListener('popstate', syncPath)
    return () => window.removeEventListener('popstate', syncPath)
  }, [])

  useEffect(() => {
    function handleExpiredSession() {
      setCurrentUser(null)
      setTransactions([])
      setIsLoading(true)
      window.history.replaceState({}, '', '/login')
      setPath('/login')
    }
    window.addEventListener('pennywise:unauthorized', handleExpiredSession)
    return () => window.removeEventListener('pennywise:unauthorized', handleExpiredSession)
  }, [])

  const navigate = useCallback((event, destination) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }

    event.preventDefault()
    if (window.location.pathname !== destination) {
      window.history.pushState({}, '', destination)
    }
    setPath(destination)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const retryTransactions = useCallback(() => {
    setLoadError('')
    setIsLoading(true)
    setTransactionRefreshKey((current) => current + 1)
  }, [])

  const income = useMemo(
    () =>
      currentMonthTransactions
        .filter((transaction) => transaction.type === 'income')
        .reduce((total, transaction) => total + transaction.amount, 0),
    [currentMonthTransactions],
  )

  const expenses = useMemo(
    () =>
      currentMonthTransactions
        .filter((transaction) => transaction.type === 'expense')
        .reduce((total, transaction) => total + transaction.amount, 0),
    [currentMonthTransactions],
  )

  const categoryTotals = useMemo(() => {
    const totals = currentMonthTransactions.reduce((result, transaction) => {
      if (transaction.type === 'expense') {
        result[transaction.category] =
          (result[transaction.category] || 0) + transaction.amount
      }
      return result
    }, {})

    return Object.entries(totals).sort(([, first], [, second]) => second - first)
  }, [currentMonthTransactions])

  const addTransaction = useCallback(async (transaction) => {
    const savedTransaction = await createTransaction(transaction)
    setTransactions((current) => [savedTransaction, ...current])
  }, [])

  const deleteTransaction = useCallback(async (transactionId) => {
    await removeTransaction(transactionId)
    setTransactions((current) =>
      current.filter((transaction) => transaction.id !== transactionId),
    )
  }, [])

  const authenticate = useCallback((user) => {
    setCurrentUser(user)
    setTransactions([])
    setIsLoading(true)
    setLoadError('')
    setAuthError('')
    window.history.replaceState({}, '', '/')
    setPath('/')
  }, [])

  const logout = useCallback(async () => {
    try {
      await signOut()
      setCurrentUser(null)
      setTransactions([])
      setIsLoading(true)
      setAuthError('')
      window.history.replaceState({}, '', '/login')
      setPath('/login')
    } catch (error) {
      setAuthError(`Could not sign out: ${error.message}`)
    }
  }, [])

  const activePage =
    currentUser && pageTitles[path] && path !== '/login' ? path : '/'
  const pageName = pageTitles[activePage]

  useEffect(() => {
    if (authLoading) {
      return
    }
    const destination = currentUser ? activePage : '/login'
    if (window.location.pathname !== destination) {
      window.history.replaceState({}, '', destination)
    }
  }, [activePage, authLoading, currentUser])

  useEffect(() => {
    document.title = `${currentUser ? pageName : 'Sign in'} | Pennywise`
  }, [currentUser, pageName])

  if (authLoading) {
    return <main className="auth-loading">Checking your sign-in…</main>
  }

  if (!currentUser) {
    return <LoginPage onAuthenticated={authenticate} serviceError={authError} />
  }

  let page
  if (activePage === '/transactions') {
    page = (
      <TransactionsPage
        transactions={transactions}
        isLoading={isLoading}
        loadError={loadError}
        onAddTransaction={addTransaction}
        onDeleteTransaction={deleteTransaction}
        onNavigate={navigate}
      />
    )
  } else if (activePage === '/budgets') {
    page = (
      <BudgetsPage
        transactions={transactions}
        currentUser={currentUser}
        transactionsLoading={isLoading}
        loadError={loadError}
      />
    )
  } else if (activePage === '/profile') {
    page = <ProfilePage user={currentUser} onLogout={logout} />
  } else {
    page = (
      <OverviewPage
        income={income}
        expenses={expenses}
        transactions={transactions}
        monthTransactions={currentMonthTransactions}
        categoryTotals={categoryTotals}
        loadError={loadError}
        isLoading={isLoading}
        onAddTransaction={addTransaction}
        onDeleteTransaction={deleteTransaction}
        onNavigate={navigate}
      />
    )
  }

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={navigate}
        currentUser={currentUser}
        onLogout={logout}
      />
      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> {pageName}</div>
          <div className="topbar-actions">
            <span className={`role-chip role-${currentUser.role}`}>{currentUser.role}</span>
            <span className="current-month">
              {new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date())}
            </span>
          </div>
        </header>

        {(loadError || authError) && (
          <div className="error-banner" role="alert">
            <span>{loadError || authError}</span>
            {loadError && (
              <button type="button" onClick={retryTransactions}>Retry</button>
            )}
          </div>
        )}
        {page}
        <footer className="page-footer">
          Made for a little more peace of mind
          <span aria-hidden="true"><Sparkles size={13} /></span>
        </footer>
      </main>
    </div>
  )
}

export default App
