# Payroll

The full design, with the greytHR research, the legal sources and the open questions, is in the architecture document that was approved on 31 December 2026. This file explains what is in the code now.

## State

| Phase | Content | State |
|---|---|---|
| 1, 2 | Research and design | Done |
| 3 | Tables and database rules | Done |
| 4 | Permissions, guards, audit events, first actions | Done |
| 5 | Engines, legal rules, golden cases | Built. Open until the payroll adviser has confirmed the rules and the examples |
| 6 | Components, structures, salaries, revisions | Done |
| 7 | Months, inputs, loss of pay, CSV import | Next |
| 8 to 14 | Runs, tax declarations, payment | Not started |

The screens are Payroll > Salaries, Structures and Settings, for Super Admin and HR Admin. Nothing calculates a payroll or pays a salary yet.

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

## Permissions

`lib/payroll/operations.ts` has one row for each operation: who may do it, for whom, and the extra rules (not for yourself, second person, recent sign-in, not in a sandbox, audit). `server/payroll/guard.ts` applies the rows. Add a new operation there first, then use one of these:

- `payrollAction()` in `server/actions/payroll/*` for changes
- `payrollRoute()` in `app/api/payroll/*` for files and progress
- `payrollRead()` in pages

They check the person, the permission, the sandbox and the limit, then run the work in one transaction of `withPayroll()`. The work must also:

- call `allow({ employeeId, madeById })` for each record, or use `people()` as the filter of a list. Lists of tables with an `employeeId` must filter with it.
- store `onePersonApproved` when `allow()` answers `onePerson: true`.
- leave out amounts when `amounts` is false.
- call `log()`. The event is `payroll.` and the name of the operation.

An operation that forgets `allow()` or `log()` when its row needs them fails, and its change is undone. The guard cannot see whether a list with many people checked every one of them, so test that for each such operation.

The audit log drops fields with names such as `hash` or `token`. Call the hash of a bank file `fingerprint`.

Nobody can change their own salary, so a company with one admin needs a second admin for that person's salary. "One person may approve" does not change this.

The scheduler route comes with phase 8. It has no signed-in person, so it is not in the list.

## Structures and salaries

- A structure has versions, each with a start date. A saved version never changes. A salary uses the version that is valid on its first day, and people move to a newer version with their next salary.
- A salary is a request until another admin approves it. A new request replaces the one that waits. After approval the earlier salary ends the day before.
- An approved salary cannot be changed or removed, also when it was a mistake: enter a new one from a later date. Two salaries cannot start on the same day.
- The import first shows every change, then saves all rows or none.
- "Employer contributions in the CTC" (`EMPLOYER_SHARE`) is the company's choice on the first screen. It is a fixed amount, ₹3,250, which is 13% of the PF ceiling. For wages below the ceiling, change it for that person. The preview says when it does not match.
- Contractors and consultants are not in the list.
- A backdated salary does not pay the difference yet. That is phase 12.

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

The rows are in `lib/payroll/rule-data.ts` and in the migration `payroll_rules`. A test checks that both are the same. A company can use a rule only after its adviser has confirmed it (`statutory_rule_checks`, `confirmPayrollRule`). [payroll-adviser-check.md](payroll-adviser-check.md) is the list for the adviser.

- A new rate is a new row in a new migration. Give the old row its last day. Never change a value that was used.
- Labour welfare fund for Maharashtra has no row, because the amounts are not confirmed. June and December stop with a message until it exists.
- Income tax ends in March 2027. **The first payroll month, April 2027, cannot be calculated before the rule for 2027-28 is added.**
- A rule that changes during a month stops the calculation. For PF this is September 2026.
- A state without a Professional Tax rule stops the calculation, also when that state has no such tax. Add a row with the amount 0 then.

## Calculation

`calculate(input, rules)` in `lib/payroll/calculate.ts` makes the salary of one person for one month. It does not read the database. Its parts are `salary.ts` (CTC, days, earnings), `statutory.ts` (wages, PF, ESI, Professional Tax, welfare fund) and `tax.ts`. Nothing calls it yet: phase 8 reads the data and stores the result.

- A blocking problem gives no lines. All problems are listed together where possible.
- Every line has a trace with the formula and the values, and the id of its legal rule.
- Lines are rounded to the paisa. PF, tax and the net salary are rounded to the rupee, ESI to the next rupee. The line `ROUNDING` keeps the total exact.
- The CTC is split into the components of the structure. An `EMPLOYER_CONTRIBUTION` line keeps a part of the CTC free for the employer's share. Without it, the employer's share comes on top of the CTC.
- Income tax spreads the tax of the year over the months left, also for a bonus.

A lint rule forbids `Number`, `Math` and `toNumber` in `lib/payroll`.

## Deployment

The migration makes the extension `btree_gist` and the role `payroll_app`. The database user of `DIRECT_URL` needs the right to create roles.

## Tests

```
set TEST_DATABASE_URL=postgresql://...   (a disposable local database)
set DATABASE_URL=%TEST_DATABASE_URL%
npx vitest run lib/payroll test/payroll
```
