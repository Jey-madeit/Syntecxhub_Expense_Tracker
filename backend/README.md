# Backend

## Local setup

Requires Node.js 20.19 or later and a reachable MongoDB instance.

1. Copy `.env.example` to `.env` and set `MONGODB_URI`.
2. Set `ADMIN_EMAIL` and a new `ADMIN_PASSWORD` (12–128 characters) for the administrator account that must be provisioned or reset.
3. Install and start the API:

   ```powershell
   npm ci
   npm run dev
   ```

4. In another terminal, provision the administrator with the same environment:

   ```powershell
   npm run admin:provision
   ```

Do not commit `.env` or use development credentials in production. The API no
longer creates administrator credentials during startup. The provisioning
command explicitly creates or resets the account using `scrypt` password
hashing; run it with a fresh secret before exposing the service.

## Storage and migration

The API requires `MONGODB_URI` and uses separate `users`, `budgets`,
`transactions`, `sessions`, and `migrations` collections. It fails startup
without MongoDB and has no runtime JSON fallback.

At startup, `data/store.json` is imported once if present. Set
`LEGACY_DATA_FILE` to select another legacy file (`DATA_FILE` remains
available as a migration-only compatibility setting). The insert-only
migration can resume after interruption and does not overwrite existing
records. The source JSON remains unchanged: back it up, verify record counts
and ownership in MongoDB, and remove the legacy file securely when it is no
longer needed.

Legacy administrator accounts are disabled for login during import until
`npm run admin:provision` resets their credentials. Sessions are persisted in
MongoDB using a hash of the cookie token, checked against their expiration,
and removed by a TTL index.

## Production requirements

- Use a managed MongoDB deployment or a properly operated replica set, with
  authentication, TLS, a least-privilege database user, network allowlists,
  encrypted backups, and tested restore procedures.
- Inject `MONGODB_URI` and administrator provisioning credentials from a
  secret manager. Rotate credentials that were previously present in local
  files or otherwise exposed.
- Set `NODE_ENV=production` and serve only through HTTPS. The API rejects
  non-HTTPS production requests, sets `Secure` session cookies and HSTS, and
  supports a TLS-terminating reverse proxy only when `TRUST_PROXY=true`.
  Configure that proxy to overwrite `X-Forwarded-Proto`; never expose the API
  directly when trusting forwarded headers.
- Set `APP_ORIGINS` to the exact frontend origins. Bind `HOST` to the
  deployment's private interface and restrict ingress to the trusted proxy.
- `/api/health` checks MongoDB availability and returns `503` if the database
  cannot be reached. The process handles `SIGINT` and `SIGTERM` for graceful
  shutdown.
- Configure platform-level monitoring, alerting, TLS renewal, backup
  retention, and disaster-recovery drills before production use.

## Checks

```powershell
npm ci
npm test
npm run check
```

Tests use an injected in-memory adapter and do not require a live MongoDB
service.
