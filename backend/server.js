import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createMongoPersistence, migrateLegacyJson } from './persistence.js'

const scrypt = promisify(scryptCallback)
const cookieName = 'pennywise_session'
const sessionLifetime = 8 * 60 * 60 * 1000
const maxRequestBytes = 16 * 1024
const budgetCategories = new Set([
  'Food & Dining',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Health',
  'Entertainment',
  'Other',
])
const transactionTypes = new Set(['expense', 'income'])
const directory = dirname(fileURLToPath(import.meta.url))
try {
  process.loadEnvFile(join(directory, '.env'))
} catch (error) {
  if (error.code !== 'ENOENT') {
    throw error
  }
}

const allowedOrigins = new Set(
  (process.env.APP_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
)
const attempts = new Map()

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...(process.env.NODE_ENV === 'production'
      ? { 'Strict-Transport-Security': 'max-age=15552000' }
      : {}),
    ...headers,
  })
  response.end(JSON.stringify(body))
}

function fail(status, message) {
  throw new HttpError(status, message)
}

async function readJson(request) {
  if (!request.headers['content-type']?.includes('application/json')) {
    fail(415, 'Send this request as JSON.')
  }

  const chunks = []
  let length = 0
  for await (const chunk of request) {
    length += chunk.length
    if (length > maxRequestBytes) {
      fail(413, 'Request body is too large.')
    }
    chunks.push(chunk)
  }

  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      fail(400, 'Request body must be a JSON object.')
    }
    return body
  } catch (error) {
    if (error instanceof HttpError) {
      throw error
    }
    fail(400, 'Request body contains invalid JSON.')
  }
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  }
}

function readCookie(request, name) {
  const prefix = `${name}=`
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
  const token = cookie?.slice(prefix.length)
  return token && /^[A-Za-z0-9_-]+$/.test(token) ? token : null
}

function sessionCookie(value, maxAge) {
  const secure = process.env.NODE_ENV === 'development' ? '' : '; Secure'
  return `${cookieName}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`
}

function isHttpsRequest(request) {
  if (request.socket.encrypted) {
    return true
  }
  if (process.env.TRUST_PROXY !== 'true') {
    return false
  }
  return request.headers['x-forwarded-proto']
    ?.split(',')[0]
    .trim()
    .toLowerCase() === 'https'
}

async function userFromRequest(request, persistence) {
  const token = readCookie(request, cookieName)
  const session = token && await persistence.findSession(token)
  if (!session) {
    return null
  }
  return persistence.findUserById(session.userId)
}

async function requireUser(request, persistence) {
  const user = await userFromRequest(request, persistence)
  if (!user) {
    fail(401, 'Please sign in to continue.')
  }
  return user
}

async function createSession(user, response, persistence) {
  const token = randomBytes(32).toString('base64url')
  await persistence.createSession(token, user.id, Date.now() + sessionLifetime)
  response.setHeader('Set-Cookie', sessionCookie(token, sessionLifetime / 1000))
}

function applyRateLimit(request, route) {
  const key = `${route}:${request.socket.remoteAddress || 'unknown'}`
  const now = Date.now()
  const recentAttempts = (attempts.get(key) || []).filter((time) => now - time < 15 * 60 * 1000)
  if (recentAttempts.length >= 10) {
    fail(429, 'Too many attempts. Please wait a little and try again.')
  }
  recentAttempts.push(now)
  attempts.set(key, recentAttempts)
}

function validateCredentials(emailValue, password) {
  const email = typeof emailValue === 'string' ? emailValue.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    fail(400, 'Enter a valid email address.')
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    fail(400, 'Password must be between 12 and 128 characters.')
  }
  return email
}

async function verifyPassword(user, password) {
  const salt = user?.salt || 'pennywise-invalid-account-salt'
  const candidate = await scrypt(password, salt, 64)
  const expected = user ? Buffer.from(user.passwordHash, 'hex') : Buffer.alloc(64)
  return timingSafeEqual(candidate, expected)
}

async function validateBudget(body, currentUser, persistence, existingBudget = null) {
  const category = body.category ?? existingBudget?.category
  const month = body.month ?? existingBudget?.month
  const amount = Number(body.limit ?? existingBudget?.limit)

  if (typeof category !== 'string' || !budgetCategories.has(category)) {
    fail(400, 'Choose a valid budget category.')
  }
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    fail(400, 'Choose a valid budget month.')
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    fail(400, 'Budget limit must be greater than zero and at most 10,000,000.')
  }

  let userId = existingBudget?.userId || currentUser.id
  if (currentUser.role === 'admin') {
    userId = body.ownerId || userId
    if (!await persistence.findUserById(userId)) {
      fail(400, 'Choose an existing budget owner.')
    }
  } else if (body.ownerId && body.ownerId !== currentUser.id) {
    fail(403, 'You can only create or update your own budgets.')
  }

  return { category, month, limit: amount, userId }
}

async function budgetResponse(budget, persistence) {
  const owner = await persistence.findUserById(budget.userId)
  return {
    id: budget.id,
    category: budget.category,
    month: budget.month,
    limit: budget.limit,
    userId: budget.userId,
    ownerName: owner?.name || 'Unknown user',
    ownerEmail: owner?.email || '',
    createdAt: budget.createdAt,
  }
}

function validateTransaction(body) {
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const type = body.type
  const amount = Number(body.amount)
  const date = body.date

  if (!description || description.length > 60) {
    fail(400, 'Description must be between 1 and 60 characters.')
  }
  if (!transactionTypes.has(type)) {
    fail(400, 'Choose a valid transaction type.')
  }
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 10_000_000 ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8
  ) {
    fail(400, 'Amount must be positive, no greater than 10,000,000, and have at most two decimals.')
  }
  const parsedDate =
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00.000Z`)
      : null
  if (
    !parsedDate ||
    !Number.isFinite(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    fail(400, 'Choose a valid transaction date.')
  }

  const category = type === 'income' ? 'Income' : body.category
  if (type === 'expense' && (typeof category !== 'string' || !budgetCategories.has(category))) {
    fail(400, 'Choose a valid expense category.')
  }
  return { description, type, amount, date, category }
}

function transactionResponse(transaction) {
  return {
    id: transaction.id,
    description: transaction.description,
    type: transaction.type,
    amount: transaction.amount,
    date: transaction.date,
    category: transaction.category,
    createdAt: transaction.createdAt,
  }
}

async function handleRequest(request, response, persistence) {
  if (process.env.NODE_ENV === 'production' && !isHttpsRequest(request)) {
    fail(400, 'HTTPS is required.')
  }

  const origin = request.headers.origin
  if (
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method) &&
    origin &&
    !allowedOrigins.has(origin)
  ) {
    fail(403, 'This origin is not allowed to modify account data.')
  }

  const url = new URL(request.url, 'http://localhost')
  const { pathname } = url

  if (request.method === 'GET' && pathname === '/api/health') {
    try {
      await persistence.healthCheck()
      sendJson(response, 200, { ok: true })
    } catch (error) {
      console.error('Health check failed:', error.name)
      sendJson(response, 503, { ok: false })
    }
    return
  }

  if (request.method === 'GET' && pathname === '/api/auth/me') {
    const user = await requireUser(request, persistence)
    sendJson(response, 200, { user: publicUser(user) })
    return
  }

  if (request.method === 'POST' && pathname === '/api/auth/register') {
    applyRateLimit(request, 'register')
    const body = await readJson(request)
    const email = validateCredentials(body.email, body.password)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 80) {
      fail(400, 'Name must be between 1 and 80 characters.')
    }
    const salt = randomBytes(16).toString('hex')
    const passwordHash = (await scrypt(body.password, salt, 64)).toString('hex')
    const user = {
      id: randomUUID(),
      name,
      email,
      role: 'user',
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    }
    try {
      await persistence.createUser(user)
    } catch (error) {
      if (error.code === 11000) {
        fail(409, 'An account with that email already exists.')
      }
      throw error
    }
    await createSession(user, response, persistence)
    sendJson(response, 201, { user: publicUser(user) })
    return
  }

  if (request.method === 'POST' && pathname === '/api/auth/login') {
    applyRateLimit(request, 'login')
    const body = await readJson(request)
    if (typeof body.password !== 'string' || body.password.length > 128) {
      fail(400, 'Enter a valid email and password.')
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const user = await persistence.findUserByEmail(email)
    const validPassword = await verifyPassword(user, body.password)
    if (!user || user.passwordResetRequired || !validPassword) {
      fail(401, 'Email or password is incorrect.')
    }
    await createSession(user, response, persistence)
    sendJson(response, 200, { user: publicUser(user) })
    return
  }

  if (request.method === 'POST' && pathname === '/api/auth/logout') {
    const token = readCookie(request, cookieName)
    if (token) {
      await persistence.deleteSession(token)
    }
    sendJson(response, 200, { ok: true }, {
      'Set-Cookie': sessionCookie('', 0),
    })
    return
  }

  if (request.method === 'GET' && pathname === '/api/users') {
    const currentUser = await requireUser(request, persistence)
    if (currentUser.role !== 'admin') {
      fail(403, 'Only admins can view the user list.')
    }
    sendJson(response, 200, {
      users: (await persistence.listUsers())
        .map(publicUser)
        .sort((first, second) => first.name.localeCompare(second.name)),
    })
    return
  }

  if (request.method === 'GET' && pathname === '/api/transactions') {
    const currentUser = await requireUser(request, persistence)
    const transactions = (await persistence.listTransactions(currentUser.id))
      .map(transactionResponse)
    sendJson(response, 200, { transactions })
    return
  }

  if (request.method === 'POST' && pathname === '/api/transactions') {
    const currentUser = await requireUser(request, persistence)
    const body = await readJson(request)
    const fields = validateTransaction(body)
    const transaction = await persistence.createTransaction({
      id: randomUUID(),
      userId: currentUser.id,
      ...fields,
      createdAt: new Date().toISOString(),
    })
    sendJson(response, 201, { transaction: transactionResponse(transaction) })
    return
  }

  const transactionMatch = pathname.match(/^\/api\/transactions\/([^/]+)$/)
  if (transactionMatch && request.method === 'DELETE') {
    const currentUser = await requireUser(request, persistence)
    const transactionId = decodeURIComponent(transactionMatch[1])
    if (!await persistence.deleteTransaction(transactionId, currentUser.id)) {
      fail(404, 'Transaction not found.')
    }
    sendJson(response, 200, { ok: true })
    return
  }

  if (request.method === 'GET' && pathname === '/api/budgets') {
    const currentUser = await requireUser(request, persistence)
    const budgets = await Promise.all(
      (await persistence.listBudgets(currentUser))
        .map((budget) => budgetResponse(budget, persistence)),
    )
    sendJson(response, 200, { budgets })
    return
  }

  if (request.method === 'POST' && pathname === '/api/budgets') {
    const currentUser = await requireUser(request, persistence)
    const body = await readJson(request)
    const fields = await validateBudget(body, currentUser, persistence)
    const budget = {
      id: randomUUID(),
      ...fields,
      createdAt: new Date().toISOString(),
    }
    try {
      await persistence.createBudget(budget)
    } catch (error) {
      if (error.code === 11000) {
        fail(409, 'A budget already exists for that category and month.')
      }
      throw error
    }
    sendJson(response, 201, { budget: await budgetResponse(budget, persistence) })
    return
  }

  const budgetMatch = pathname.match(/^\/api\/budgets\/([^/]+)$/)
  if (budgetMatch && request.method === 'PATCH') {
    const currentUser = await requireUser(request, persistence)
    const body = await readJson(request)
    const budgetId = decodeURIComponent(budgetMatch[1])
    const existing = await persistence.findBudget(budgetId)
    if (!existing || (currentUser.role !== 'admin' && existing.userId !== currentUser.id)) {
      fail(404, 'Budget not found.')
    }
    const fields = await validateBudget(body, currentUser, persistence, existing)
    let budget
    try {
      budget = await persistence.updateBudget(budgetId, fields, currentUser)
    } catch (error) {
      if (error.code === 11000) {
        fail(409, 'A budget already exists for that category and month.')
      }
      throw error
    }
    if (!budget) {
      fail(404, 'Budget not found.')
    }
    sendJson(response, 200, { budget: await budgetResponse(budget, persistence) })
    return
  }

  if (budgetMatch && request.method === 'DELETE') {
    const currentUser = await requireUser(request, persistence)
    const budgetId = decodeURIComponent(budgetMatch[1])
    if (!await persistence.deleteBudget(budgetId, currentUser)) {
      fail(404, 'Budget not found.')
    }
    sendJson(response, 200, { ok: true })
    return
  }

  sendJson(response, 404, { error: 'Endpoint not found.' })
}

export async function start(options = {}) {
  let persistence = options.persistence
  let ownsPersistence = false
  if (!persistence) {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is required to start the application.')
    }
    persistence = await createMongoPersistence(process.env.MONGODB_URI)
    ownsPersistence = true
  }
  try {
    await migrateLegacyJson(
      persistence,
      options.legacyFile ||
        process.env.LEGACY_DATA_FILE ||
        process.env.DATA_FILE ||
        join(directory, 'data', 'store.json'),
    )
  } catch (error) {
    if (ownsPersistence) {
      await persistence.close()
    }
    throw error
  }
  const server = createServer((request, response) => {
    handleRequest(request, response, persistence).catch((error) => {
      const status = Number.isInteger(error.status) ? error.status : 500
      if (status >= 500) {
        console.error('Request failed.')
      }
      if (!response.headersSent) {
        sendJson(response, status, {
          error: status === 500 ? 'The server could not complete the request.' : error.message,
        })
      } else {
        response.destroy()
      }
    })
  })

  const port = options.port ?? Number(process.env.PORT || 3001)
  const host = options.host || process.env.HOST || '127.0.0.1'
  try {
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen)
      server.listen(port, host, resolveListen)
    })
  } catch (error) {
    if (ownsPersistence) {
      await persistence.close()
    }
    throw error
  }
  if (options.log !== false) {
    console.log(`app listening on http://${host}:${server.address().port}`)
  }
  if (ownsPersistence) {
    server.once('close', () => {
      persistence.close().catch((error) => {
        console.error('Database shutdown failed:', error.name)
        process.exitCode = 1
      })
    })
  }
  return server
}

const entryFile = process.argv[1] && resolve(process.argv[1])
if (entryFile === fileURLToPath(import.meta.url)) {
  start()
    .then((server) => {
      const shutdown = () => {
        server.close((error) => {
          if (error) {
            console.error('Application shutdown failed.')
            process.exitCode = 1
          }
        })
      }
      process.once('SIGINT', shutdown)
      process.once('SIGTERM', shutdown)
    })
    .catch((error) => {
      const reason = error.message === 'MONGODB_URI is required to start the application.'
        ? 'MONGODB_URI is required.'
        : `MongoDB or server configuration error (${error.name}).`
      console.error(`Application startup failed: ${reason}`)
      process.exitCode = 1
    })
}
