import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createMongoPersistence } from './persistence.js'

const scrypt = promisify(scryptCallback)
const directory = dirname(fileURLToPath(import.meta.url))

try {
  process.loadEnvFile(join(directory, '.env'))
} catch (error) {
  if (error.code !== 'ENOENT') {
    throw error
  }
}

const { MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env
const email = ADMIN_EMAIL?.trim().toLowerCase()
if (!MONGODB_URI || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error('Set MONGODB_URI and a valid ADMIN_EMAIL before provisioning.')
}
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 || ADMIN_PASSWORD.length > 128) {
  throw new Error('ADMIN_PASSWORD must be between 12 and 128 characters.')
}

const salt = randomBytes(16).toString('hex')
const passwordHash = (await scrypt(ADMIN_PASSWORD, salt, 64)).toString('hex')
const persistence = await createMongoPersistence(MONGODB_URI)
try {
  await persistence.ensureIndexes()
  await persistence.provisionAdmin({
    id: randomUUID(),
    name: ADMIN_NAME?.trim() || 'Pennywise Admin',
    email,
    role: 'admin',
    salt,
    passwordHash,
    createdAt: new Date().toISOString(),
  })
  console.log('Administrator account provisioned.')
} finally {
  await persistence.close()
}
