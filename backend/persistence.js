import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MongoClient } from 'mongodb'

const directory = dirname(fileURLToPath(import.meta.url))
const legacyMigrationId = 'legacy-json-v1'

function withoutMongoId(document) {
  if (!document) {
    return null
  }
  const { _id, ...record } = document
  return record
}

export async function createMongoPersistence(uri) {
  const client = new MongoClient(uri)
  await client.connect()
  const db = client.db()
  const users = db.collection('users')
  const budgets = db.collection('budgets')
  const transactions = db.collection('transactions')
  const sessions = db.collection('sessions')
  const migrations = db.collection('migrations')

  const persistence = {
    async healthCheck() {
      await db.command({ ping: 1 })
    },
    async ensureIndexes() {
      await Promise.all([
        users.createIndex({ email: 1 }, { unique: true }),
        budgets.createIndex(
          { userId: 1, category: 1, month: 1 },
          { unique: true },
        ),
        budgets.createIndex({ month: -1 }),
        transactions.createIndex({ userId: 1, date: -1, createdAt: -1 }),
        sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        sessions.createIndex({ userId: 1 }),
      ])
    },
    async findUserByEmail(email) {
      return withoutMongoId(await users.findOne({ email }))
    },
    async findUserById(id) {
      return withoutMongoId(await users.findOne({ _id: id }))
    },
    async listUsers() {
      return (await users.find().toArray()).map(withoutMongoId)
    },
    async createUser(user) {
      await users.insertOne({ ...user, _id: user.id })
      return user
    },
    async provisionAdmin(admin) {
      const existing = await users.findOne({ email: admin.email })
      const record = {
        ...admin,
        id: existing?.id || admin.id,
        passwordResetRequired: false,
        createdAt: existing?.createdAt || admin.createdAt,
      }
      await users.replaceOne(
        { _id: existing?._id || admin.id },
        { ...record, _id: existing?._id || admin.id },
        { upsert: true },
      )
      return record
    },
    async listTransactions(userId) {
      return (await transactions
        .find({ userId })
        .sort({ date: -1, createdAt: -1 })
        .toArray()).map(withoutMongoId)
    },
    async createTransaction(transaction) {
      await transactions.insertOne({ ...transaction, _id: transaction.id })
      return transaction
    },
    async deleteTransaction(id, userId) {
      const result = await transactions.deleteOne({ _id: id, userId })
      return result.deletedCount > 0
    },
    async listBudgets(user) {
      const query = user.role === 'admin' ? {} : { userId: user.id }
      return (await budgets.find(query).sort({ month: -1 }).toArray()).map(withoutMongoId)
    },
    async createBudget(budget) {
      await budgets.insertOne({ ...budget, _id: budget.id })
      return budget
    },
    async findBudget(id) {
      return withoutMongoId(await budgets.findOne({ _id: id }))
    },
    async updateBudget(id, fields, currentUser) {
      const query = { _id: id }
      if (currentUser.role !== 'admin') {
        query.userId = currentUser.id
      }
      const result = await budgets.updateOne(query, { $set: fields })
      return result.matchedCount ? this.findBudget(id) : null
    },
    async deleteBudget(id, currentUser) {
      const query = { _id: id }
      if (currentUser.role !== 'admin') {
        query.userId = currentUser.id
      }
      const result = await budgets.deleteOne(query)
      return result.deletedCount > 0
    },
    async createSession(token, userId, expiresAt) {
      const tokenHash = createHash('sha256').update(token).digest('hex')
      await sessions.insertOne({ _id: tokenHash, userId, expiresAt: new Date(expiresAt) })
    },
    async findSession(token) {
      const tokenHash = createHash('sha256').update(token).digest('hex')
      return sessions.findOne({ _id: tokenHash, expiresAt: { $gt: new Date() } })
    },
    async deleteSession(token) {
      const tokenHash = createHash('sha256').update(token).digest('hex')
      await sessions.deleteOne({ _id: tokenHash })
    },
    async hasMigration(id) {
      return Boolean(await migrations.findOne({ _id: id }))
    },
    async importLegacyData(id, data, sourceHash) {
      const importedUsers = data.users.map((user) =>
        user.role === 'admin'
          ? { ...user, passwordResetRequired: true }
          : user,
      )
      for (const [collection, records] of [
        [users, importedUsers],
        [budgets, data.budgets],
        [transactions, data.transactions],
      ]) {
        for (const record of records) {
          await collection.updateOne(
            { _id: record.id },
            { $setOnInsert: { ...record, _id: record.id } },
            { upsert: true },
          )
        }
      }
      await migrations.updateOne(
        { _id: id },
        { $setOnInsert: { sourceHash, completedAt: new Date() } },
        { upsert: true },
      )
    },
    async close() {
      await client.close()
    },
  }

  return persistence
}

export async function migrateLegacyJson(persistence, legacyFile = join(directory, 'data', 'store.json')) {
  await persistence.ensureIndexes()
  if (await persistence.hasMigration(legacyMigrationId)) {
    return
  }

  let contents
  try {
    contents = await readFile(legacyFile, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') {
      return
    }
    throw error
  }

  const data = JSON.parse(contents)
  if (
    !data ||
    !Array.isArray(data.users) ||
    !Array.isArray(data.budgets) ||
    (data.transactions !== undefined && !Array.isArray(data.transactions))
  ) {
    throw new Error('The legacy data store has an invalid shape.')
  }
  data.transactions ||= []
  for (const collectionName of ['users', 'budgets', 'transactions']) {
    if (data[collectionName].some((record) => !record || typeof record.id !== 'string')) {
      throw new Error(`The legacy ${collectionName} collection has an invalid record.`)
    }
  }
  const sourceHash = createHash('sha256').update(contents).digest('hex')
  await persistence.importLegacyData(legacyMigrationId, data, sourceHash)
}
