async function request(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('The server returned an invalid response.')
  }
  if (!response.ok) {
    const error = new Error(
      result.error || `The request could not be completed (HTTP ${response.status}).`,
    )
    error.status = response.status
    if (
      response.status === 401 &&
      !path.startsWith('/api/auth/login') &&
      !path.startsWith('/api/auth/register')
    ) {
      window.dispatchEvent(new Event('pennywise:unauthorized'))
    }
    throw error
  }
  return result
}

export async function getCurrentUser() {
  const response = await fetch('/api/auth/me', { credentials: 'same-origin' })
  if (response.status === 401) {
    return null
  }
  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('The authentication service returned an invalid response.')
  }
  if (!response.ok) {
    const error = new Error(
      result.error || `Could not verify the current session (HTTP ${response.status}).`,
    )
    error.status = response.status
    throw error
  }
  return result.user
}

export async function signIn(credentials) {
  const result = await request('/api/auth/login', { method: 'POST', body: credentials })
  return result.user
}

export async function signUp(account) {
  const result = await request('/api/auth/register', { method: 'POST', body: account })
  return result.user
}

export function signOut() {
  return request('/api/auth/logout', { method: 'POST', body: {} })
}

export async function getBudgets() {
  const result = await request('/api/budgets')
  return result.budgets
}

export async function getUsers() {
  const result = await request('/api/users')
  return result.users
}

export async function getTransactions(signal) {
  const result = await request('/api/transactions', { signal })
  if (!Array.isArray(result.transactions)) {
    throw new Error('The server returned an invalid transaction list.')
  }
  return result.transactions
}

export async function createTransaction(transaction) {
  const result = await request('/api/transactions', {
    method: 'POST',
    body: transaction,
  })
  return result.transaction
}

export function removeTransaction(transactionId) {
  return request(`/api/transactions/${encodeURIComponent(transactionId)}`, {
    method: 'DELETE',
  })
}

export async function createBudget(budget) {
  const result = await request('/api/budgets', { method: 'POST', body: budget })
  return result.budget
}

export async function updateBudget(budgetId, budget) {
  const result = await request(`/api/budgets/${encodeURIComponent(budgetId)}`, {
    method: 'PATCH',
    body: budget,
  })
  return result.budget
}

export function removeBudget(budgetId) {
  return request(`/api/budgets/${encodeURIComponent(budgetId)}`, { method: 'DELETE' })
}
