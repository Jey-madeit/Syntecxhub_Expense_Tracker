# Pennywise Expense Tracker

A responsive React expense tracker with authenticated pages for the overview,
transactions, budgets, and profile.

## Run locally

Requires Node.js 20.19 or later, a reachable MongoDB instance, and the backend
configured as described in [backend setup](../../backend/README.md).

Start the backend from the repository root:

```powershell
Set-Location backend
npm ci
npm run dev
```

In another terminal, start the frontend:

```powershell
Set-Location frontend\expense-tracker
npm ci
npm run dev
```

The API migrates the legacy `backend/data/store.json` file to MongoDB once.
Legacy administrator accounts cannot sign in until their password is reset
with `npm run admin:provision` from the backend directory.

## Roles and budgets

- Users can create, edit, and delete their own category budgets.
- Admins can view and manage all users’ budgets and assign budgets to an owner.
- The API validates role permissions; selecting a role in the browser cannot
  grant admin access.
- Budget fields are category, month, and spending limit.

## Checks

```powershell
npm run lint
npm run build
```

Run backend authentication, authorization, migration, and session tests from
`backend` with `npm test`.
