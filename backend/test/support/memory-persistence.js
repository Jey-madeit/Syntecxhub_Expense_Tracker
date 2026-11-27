function duplicateKeyError() {
  const error = new Error('Duplicate key')
  error.code = 11000
  return error
}

function copy(value) {
  return structuredClone(value)
}

export function createMemoryPersistence({ now = Date.now } = {}) {
  const users = new Map()
  const budgets = new Map()
  const transactions = new Map()
  const sessions = new Map()
  const migrations = new Set()
  const budgetKey = (budget) => `${budget.userId}:${budget.category}:${budget.month}`

  return {
    async healthCheck() {},
    async ensureIndexes() {},
    async findUserByEmail(email) {
      return copy([...users.values()].find((user) => user.email === email) || null)
    },
    async findUserById(id) {
      return copy(users.get(id) || null)
    },
    async listUsers() {
      return copy([...users.values()])
    },
    async createUser(user) {
      if ([...users.values()].some((item) => item.email === user.email)) {
        throw duplicateKeyError()
      }
      users.set(user.id, copy(user))
      return copy(user)
    },
    async provisionAdmin(admin) {
      const existing = [...users.values()].find((user) => user.email === admin.email)
      const record = {
        ...admin,
        id: existing?.id || admin.id,
        passwordResetRequired: false,
        createdAt: existing?.createdAt || admin.createdAt,
      }
      users.set(record.id, copy(record))
      return copy(record)
    },
    async listTransactions(userId) {
      return copy([...transactions.values()]
        .filter((transaction) => transaction.userId === userId)
        .sort((first, second) =>
          second.date.localeCompare(first.date) ||
          second.createdAt.localeCompare(first.createdAt)))
    },
    async createTransaction(transaction) {
      transactions.set(transaction.id, copy(transaction))
      return copy(transaction)
    },
    async deleteTransaction(id, userId) {
      const transaction = transactions.get(id)
      if (!transaction || transaction.userId !== userId) {
        return false
      }
      transactions.delete(id)
      return true
    },
    async listBudgets(user) {
      return copy([...budgets.values()]
        .filter((budget) => user.role === 'admin' || budget.userId === user.id)
        .sort((first, second) => second.month.localeCompare(first.month)))
    },
    async createBudget(budget) {
      if ([...budgets.values()].some((item) => budgetKey(item) === budgetKey(budget))) {
        throw duplicateKeyError()
      }
      budgets.set(budget.id, copy(budget))
      return copy(budget)
    },
    async findBudget(id) {
      return copy(budgets.get(id) || null)
    },
    async updateBudget(id, fields, currentUser) {
      const existing = budgets.get(id)
      if (!existing || (currentUser.role !== 'admin' && existing.userId !== currentUser.id)) {
        return null
      }
      const updated = { ...existing, ...fields }
      if ([...budgets.values()].some((item) => item.id !== id && budgetKey(item) === budgetKey(updated))) {
        throw duplicateKeyError()
      }
      budgets.set(id, updated)
      return copy(updated)
    },
    async deleteBudget(id, currentUser) {
      const budget = budgets.get(id)
      if (!budget || (currentUser.role !== 'admin' && budget.userId !== currentUser.id)) {
        return false
      }
      budgets.delete(id)
      return true
    },
    async createSession(token, userId, expiresAt) {
      sessions.set(token, { userId, expiresAt })
    },
    async findSession(token) {
      const session = sessions.get(token)
      return session && session.expiresAt > now() ? copy(session) : null
    },
    async deleteSession(token) {
      sessions.delete(token)
    },
    async hasMigration(id) {
      return migrations.has(id)
    },
    async importLegacyData(id, data) {
      for (const legacyUser of data.users) {
        const record = legacyUser.role === 'admin'
          ? { ...legacyUser, passwordResetRequired: true }
          : legacyUser
        if (!users.has(record.id)) {
          users.set(record.id, copy(record))
        }
      }
      for (const record of data.budgets) {
        if (!budgets.has(record.id)) {
          budgets.set(record.id, copy(record))
        }
      }
      for (const record of data.transactions) {
        if (!transactions.has(record.id)) {
          transactions.set(record.id, copy(record))
        }
      }
      migrations.add(id)
    },
    async snapshot() {
      return {
        users: copy([...users.values()]),
        budgets: copy([...budgets.values()]),
        transactions: copy([...transactions.values()]),
      }
    },
  }
}
