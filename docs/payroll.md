# Payroll

The full design, with the greytHR research, the legal sources and the open questions, is in the architecture document that was approved on 31 December 2026. This file explains what is in the code now.

## State

| Phase | Content | State |
|---|---|---|
| 1, 2 | Research and design | Done |
| 3 | Tables and database rules | Done |
| 4 | Permissions, guards, actions, audit events | Next |
| 5 to 14 | Engines, screens, runs, tax, payment | Not started |

There is no payroll screen yet. Nothing calculates or pays a salary.

## Decisions

- First state: Maharashtra. First month: April 2027.
- HR Admin prepares, Super Admin approves. One person may do both only with `PayrollSetting.onePersonApproval`, and the run shows it.
- HR Managers do not see salaries.
- PF up to the wage ceiling, with an option for each person.
- Contractors are not paid here.
- The company's payroll adviser must check every legal rule before it is used.

## Working with the tables

Always use `withPayroll(orgId, work)` from `server/payroll/db.ts`. It starts a transaction as the database role `payroll_app`, which sees only the rows of that company. Tables of the rest of the HRMS do not have this protection, so filter them by `orgId`.

Money is `Decimal`. Never turn an amount into a `number` to calculate with it.

## Rules in the database

These are in `prisma/migrations/20270117090000_payroll/migration.sql`. Prisma does not know them, so do not lose them in a later migration.

- A run follows fixed states. The preparer cannot approve it.
- Results cannot change after a run is sent for approval.
- A locked run can be opened again only when it has no payment batch.
- One regular run for each month. A claim is in payroll once. A person is paid once for each run.
- Payments come only from locked runs, with the exact net salary. A sandbox cannot make payments.
- An approved salary and a structure in use cannot change.
- Dates of salaries and legal rules do not overlap.
- A journal is finished only when debit equals credit.
- A person with payroll records cannot be deleted.

## Legal rules

`statutory_rules` is empty. The rates come with phase 5, each with its source. A company can use one only after its adviser has checked it (`statutory_rule_checks`).

## Deployment

The migration makes the extension `btree_gist` and the role `payroll_app`. The database user of `DIRECT_URL` needs the right to create roles.

## Tests

```
set TEST_DATABASE_URL=postgresql://...   (a disposable local database)
set DATABASE_URL=%TEST_DATABASE_URL%
npx vitest run test/payroll-schema.db.test.ts
```
