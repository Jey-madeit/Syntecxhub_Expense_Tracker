import assert from 'node:assert/strict'
import { promisify } from 'node:util'
import { scrypt as scryptCallback } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createMemoryPersistence } from './support/memory-persistence.js'
import { migrateLegacyJson } from '../persistence.js'

const scrypt = promisify(scryptCallback)
const temporaryDirectory = await mkdtemp(join(tmpdir(), 'pennywise-auth-test-'))
const legacyFile = join(temporaryDirectory, 'store.json')
const adminPassword = 'test-admin-password-2026'
const adminSalt = 'legacy-admin-salt'
const legacyStore = {
  users: [{
    id: 'legacy-admin',
    name: 'Test Admin',
    email: 'admin@example.test',
    role: 'admin',
    salt: adminSalt,
    passwordHash: (await scrypt(adminPassword, adminSalt, 64)).toString('hex'),
    createdAt: '2026-01-01T00:00:00.000Z',
  }],
  budgets: [{
    id: 'legacy-budget',
    userId: 'legacy-admin',
    category: 'Other',
    month: '2026-10',
    limit: 300,
    createdAt: '2026-10-01T00:00:00.000Z',
  }],
  transactions: [{
    id: 'legacy-transaction',
    userId: 'legacy-admin',
    description: 'Imported expense',
    type: 'expense',
    amount: 12.5,
    date: '2026-10-10',
    category: 'Other',
    createdAt: '2026-10-10T00:00:00.000Z',
  }],
}
const originalLegacyContents = JSON.stringify(legacyStore)
await writeFile(legacyFile, originalLegacyContents)

let fakeNow = Date.now()
const persistence = createMemoryPersistence({ now: () => fakeNow })
const { start } = await import('../server.js')
let server = await start({ port: 0, log: false, persistence, legacyFile })
let baseUrl = `http://127.0.0.1:${server.address().port}`

async function request(path, { method = 'GET', body, cookie } = {}) {
  const headers = {}
  if (body) {
    headers['Content-Type'] = 'application/json'
  }
  if (cookie) {
    headers.Cookie = cookie
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json()
  const setCookie = response.headers.get('set-cookie')
  return {
    status: response.status,
    data,
    cookie: setCookie?.split(';')[0],
    setCookie,
  }
}

async function closeServer() {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  })
}

test('requires MongoDB unless persistence is injected for tests', async (context) => {
  context.after(async () => {
    if (server.listening) {
      await closeServer()
    }
    await rm(temporaryDirectory, { recursive: true, force: true })
  })

  process.env.MONGODB_URI = ''
  await assert.rejects(start({ port: 0, log: false }), /MONGODB_URI is required/)
  assert.equal((await request('/api/budgets')).status, 401)
  const legacyContentsAfterStartup = await readFile(legacyFile, 'utf8')
  assert.equal(legacyContentsAfterStartup, originalLegacyContents)
  const importedAdmin = await persistence.findUserById('legacy-admin')
  assert.equal(importedAdmin.passwordResetRequired, true)
  assert.deepEqual((await persistence.snapshot()).users.map((user) => user.id), ['legacy-admin'])

  const migrationFile = join(temporaryDirectory, 'complete-legacy-store.json')
  const legacyRecords = {
    users: [{
      id: 'migrated-user',
      name: 'Migrated User',
      email: 'migrated@example.test',
      role: 'user',
      salt: 'migration-salt',
      passwordHash: 'a'.repeat(128),
      createdAt: '2026-02-01T00:00:00.000Z',
    }],
    budgets: [{
      id: 'migrated-budget',
      userId: 'migrated-user',
      category: 'Food & Dining',
      month: '2026-02',
      limit: 450,
      createdAt: '2026-02-01T00:00:00.000Z',
    }],
    transactions: [{
      id: 'migrated-transaction',
      userId: 'migrated-user',
      description: 'Legacy groceries',
      type: 'expense',
      amount: 25,
      date: '2026-02-01',
      category: 'Food & Dining',
      createdAt: '2026-02-01T00:00:00.000Z',
    }],
  }
  await writeFile(migrationFile, JSON.stringify(legacyRecords))
  const migrationPersistence = createMemoryPersistence()
  await migrateLegacyJson(migrationPersistence, migrationFile)
  await migrateLegacyJson(migrationPersistence, migrationFile)
  const importedRecords = await migrationPersistence.snapshot()
  assert.deepEqual(importedRecords.users, legacyRecords.users.map((user) => ({
    ...user,
    ...(user.role === 'admin' ? { passwordResetRequired: true } : {}),
  })))
  assert.deepEqual(importedRecords.budgets, legacyRecords.budgets)
  assert.deepEqual(importedRecords.transactions, legacyRecords.transactions)

  const registration = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Test User',
      email: 'user@example.test',
      password: 'test-user-password-2026',
      role: 'admin',
    },
  })
  assert.equal(registration.status, 201)
  assert.equal(registration.data.user.role, 'user')
  assert.match(registration.setCookie, /HttpOnly/i)
  const userCookie = registration.cookie
  const duplicateRegistration = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Duplicate User',
      email: 'user@example.test',
      password: 'another-password-2026',
    },
  })
  assert.equal(duplicateRegistration.status, 409)

  const userSession = await request('/api/auth/me', { cookie: userCookie })
  const userId = userSession.data.user.id
  const transactionBody = {
    description: 'Groceries',
    amount: 25.5,
    category: 'Food & Dining',
    date: '2026-03-10',
    type: 'expense',
  }
  const transaction = await request('/api/transactions', {
    method: 'POST',
    cookie: userCookie,
    body: transactionBody,
  })
  assert.equal(transaction.status, 201)
  assert.equal(transaction.data.transaction.description, 'Groceries')
  assert.equal(transaction.data.transaction.userId, undefined)

  const invalidAmount = await request('/api/transactions', {
    method: 'POST',
    cookie: userCookie,
    body: { ...transactionBody, amount: 10.001 },
  })
  assert.equal(invalidAmount.status, 400)
  const invalidDate = await request('/api/transactions', {
    method: 'POST',
    cookie: userCookie,
    body: { ...transactionBody, date: '2026-02-30' },
  })
  assert.equal(invalidDate.status, 400)

  const concurrentTransactions = await Promise.all([
    request('/api/transactions', {
      method: 'POST',
      cookie: userCookie,
      body: { ...transactionBody, description: 'Transit' },
    }),
    request('/api/transactions', {
      method: 'POST',
      cookie: userCookie,
      body: { ...transactionBody, description: 'Lunch' },
    }),
  ])
  assert.deepEqual(concurrentTransactions.map((response) => response.status), [201, 201])

  const otherRegistration = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Other User',
      email: 'other@example.test',
      password: 'other-user-password-2026',
    },
  })
  assert.equal(otherRegistration.status, 201)
  const otherTransactions = await request('/api/transactions', {
    cookie: otherRegistration.cookie,
  })
  assert.deepEqual(otherTransactions.data.transactions, [])
  const crossUserDelete = await request(
    `/api/transactions/${transaction.data.transaction.id}`,
    { method: 'DELETE', cookie: otherRegistration.cookie },
  )
  assert.equal(crossUserDelete.status, 404)

  const userBudget = await request('/api/budgets', {
    method: 'POST',
    cookie: userCookie,
    body: { category: 'Food & Dining', month: '2026-11', limit: 500 },
  })
  assert.equal(userBudget.status, 201)
  assert.equal(userBudget.data.budget.userId, userId)
  const duplicateBudget = await request('/api/budgets', {
    method: 'POST',
    cookie: userCookie,
    body: { category: 'Food & Dining', month: '2026-11', limit: 600 },
  })
  assert.equal(duplicateBudget.status, 409)

  const userListDenied = await request('/api/users', { cookie: userCookie })
  assert.equal(userListDenied.status, 403)
  const crossOwnerCreateDenied = await request('/api/budgets', {
    method: 'POST',
    cookie: userCookie,
    body: {
      category: 'Shopping',
      month: '2026-11',
      limit: 300,
      ownerId: 'another-user',
    },
  })
  assert.equal(crossOwnerCreateDenied.status, 403)

  const disabledLegacyAdminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: {
      email: 'admin@example.test',
      password: adminPassword,
    },
  })
  assert.equal(disabledLegacyAdminLogin.status, 401)
  const newAdminSalt = 'rotated-admin-salt'
  const newAdminPassword = 'rotated-admin-password-2026'
  await persistence.provisionAdmin({
    id: 'legacy-admin',
    name: 'Test Admin',
    email: 'admin@example.test',
    role: 'admin',
    salt: newAdminSalt,
    passwordHash: (await scrypt(newAdminPassword, newAdminSalt, 64)).toString('hex'),
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: {
      email: 'admin@example.test',
      password: newAdminPassword,
    },
  })
  assert.equal(adminLogin.status, 200)
  assert.equal(adminLogin.data.user.role, 'admin')
  const adminCookie = adminLogin.cookie
  const adminTransactions = await request('/api/transactions', { cookie: adminCookie })
  assert.deepEqual(
    adminTransactions.data.transactions.map((item) => item.id),
    ['legacy-transaction'],
  )
  const adminUserList = await request('/api/users', { cookie: adminCookie })
  assert.equal(adminUserList.status, 200)
  assert.equal(adminUserList.data.users.length, 3)
  const adminBudget = await request('/api/budgets', {
    method: 'POST',
    cookie: adminCookie,
    body: { category: 'Other', month: '2026-11', limit: 250 },
  })
  assert.equal(adminBudget.status, 201)

  const userBudgets = await request('/api/budgets', { cookie: userCookie })
  assert.equal(userBudgets.data.budgets.length, 1)
  const userCannotEditAdminBudget = await request(
    `/api/budgets/${adminBudget.data.budget.id}`,
    {
      method: 'PATCH',
      cookie: userCookie,
      body: { category: 'Other', month: '2026-11', limit: 900 },
    },
  )
  assert.equal(userCannotEditAdminBudget.status, 404)

  const adminBudgets = await request('/api/budgets', { cookie: adminCookie })
  assert.equal(adminBudgets.data.budgets.length, 3)
  const update = await request(`/api/budgets/${userBudget.data.budget.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      category: 'Food & Dining',
      month: '2026-11',
      limit: 700,
      ownerId: userId,
    },
  })
  assert.equal(update.status, 200)
  assert.equal(update.data.budget.limit, 700)

  const adminDelete = await request(`/api/budgets/${userBudget.data.budget.id}`, {
    method: 'DELETE',
    cookie: adminCookie,
  })
  assert.equal(adminDelete.status, 200)
  const userDeleteDenied = await request(`/api/budgets/${adminBudget.data.budget.id}`, {
    method: 'DELETE',
    cookie: userCookie,
  })
  assert.equal(userDeleteDenied.status, 404)

  const state = await persistence.snapshot()
  assert.equal(state.users.length, 3)
  assert.equal(state.users.find((user) => user.id === userId).password, undefined)
  assert.equal(typeof state.users.find((user) => user.id === userId).passwordHash, 'string')
  assert.equal(state.transactions.length, 4)
  assert.equal(await readFile(legacyFile, 'utf8'), originalLegacyContents)

  await closeServer()
  server = await start({ port: 0, log: false, persistence, legacyFile })
  baseUrl = `http://127.0.0.1:${server.address().port}`
  assert.equal((await request('/api/auth/me', { cookie: userCookie })).status, 200)
  const loginAfterRestart = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'user@example.test', password: 'test-user-password-2026' },
  })
  assert.equal(loginAfterRestart.status, 200)
  const persistedTransactions = await request('/api/transactions', {
    cookie: loginAfterRestart.cookie,
  })
  assert.equal(persistedTransactions.data.transactions.length, 3)
  assert.ok(persistedTransactions.data.transactions.some(
    (item) => item.id === transaction.data.transaction.id,
  ))

  assert.equal((await request('/api/auth/logout', {
    method: 'POST',
    cookie: loginAfterRestart.cookie,
  })).status, 200)
  assert.equal((await request('/api/auth/me', {
    cookie: loginAfterRestart.cookie,
  })).status, 401)
  fakeNow += 9 * 60 * 60 * 1000
  assert.equal((await request('/api/auth/me', { cookie: userCookie })).status, 401)
})

test('requires HTTPS in production and accepts trusted proxy HTTPS', async () => {
  const httpsTestServer = await start({
    port: 0,
    log: false,
    persistence: createMemoryPersistence(),
    legacyFile: join(temporaryDirectory, 'missing-store.json'),
  })
  const httpsTestBaseUrl = `http://127.0.0.1:${httpsTestServer.address().port}`
  const previousNodeEnv = process.env.NODE_ENV
  const previousTrustProxy = process.env.TRUST_PROXY
  process.env.NODE_ENV = 'production'
  process.env.TRUST_PROXY = 'false'
  try {
    const insecureResponse = await fetch(`${httpsTestBaseUrl}/api/health`)
    assert.equal(insecureResponse.status, 400)

    process.env.TRUST_PROXY = 'true'
    const secureProxyResponse = await fetch(`${httpsTestBaseUrl}/api/health`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    })
    assert.equal(secureProxyResponse.status, 200)
    assert.equal(secureProxyResponse.headers.get('strict-transport-security'), 'max-age=15552000')
    const registration = await fetch(`${httpsTestBaseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({
        name: 'Secure Cookie Test',
        email: 'secure-cookie@example.test',
        password: 'secure-cookie-password-2026',
      }),
    })
    assert.equal(registration.status, 201)
    assert.match(registration.headers.get('set-cookie'), /Secure/i)
  } finally {
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previousNodeEnv
    }
    if (previousTrustProxy === undefined) {
      delete process.env.TRUST_PROXY
    } else {
      process.env.TRUST_PROXY = previousTrustProxy
    }
    await new Promise((resolve, reject) => {
      httpsTestServer.close((error) => error ? reject(error) : resolve())
    })
  }
})
