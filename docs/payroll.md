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
| 7 | Months, inputs, loss of pay, CSV import | Done |
| 8 | Jobs and calculation of a month | Done |
| 9 | Review, approval, lock | Done |
| 10 | Payslips, tax declarations, "My pay" | Done |
| 11 | Claims, loans, advances | Done |
| 12 | Arrears and leavers | Done |
| 13 | Bank file, reports, returns and journal | Built with a general CSV. Open until the bank has accepted a test file |
| 14 | Full test, security review, parallel run | Tests and review done. Open until two trial months match the present payroll: docs/payroll-go-live.md |

The screens are Payroll > Months, Salaries, Claims, Loans, Arrears, Leavers, Payments, Returns, Reports, Accounts, Structures, Tax and Settings, for Super Admin and HR Admin. An HR manager sees only Months, without amounts and reasons. Everybody with an employee record has My pay. The app never sends money: it makes a file for the bank.

## Decisions

- First state: Maharashtra. First month: April 2027.
- An admin prepares, and a Super Admin approves: each salary change, each month or settlement with its lock, and each bank payment. The Super Admin must be another person than the one who prepared it. One Super Admin may do both only with `PayrollSetting.onePersonApproval`, and the run shows it.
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

Nobody can change their own salary, and only a Super Admin approves salaries. So the salary of a Super Admin needs a second Super Admin. "One person may approve" does not change this.

The scheduler route comes with phase 8. It has no signed-in person, so it is not in the list.

## Structures and salaries

- A structure has versions, each with a start date. A saved version never changes. A salary uses the version that is valid on its first day, and people move to a newer version with their next salary.
- A salary is a request until a Super Admin approves it. A new request replaces the one that waits. After approval the earlier salary ends the day before.
- An approved salary cannot be changed or removed, also when it was a mistake: enter a new one from a later date. Two salaries cannot start on the same day.
- The import first shows every change, then saves all rows or none.
- "Employer contributions in the CTC" (`EMPLOYER_SHARE`) is the company's choice on the first screen. It is a fixed amount, ₹3,250, which is 13% of the PF ceiling. For wages below the ceiling, change it for that person. The preview says when it does not match.
- Contractors and consultants are not in the list.
- A backdated salary does not change a finished month. The difference is paid as arrears.

## Months and inputs

- Months follow each other without a gap, because income tax and ESI need the whole year. The first month can be any month from April 2026, up to 6 months ahead.
- Inputs stop after the cut-off date, or earlier when an admin closes them. A late input goes to the next month, or an admin moves the cut-off date.
- When a payroll of the month was sent for approval, its dates and inputs stay as they are.
- An input is one-time pay or a deduction: an amount, or hours for the component `OVERTIME`. Hours need the overtime values in the settings. A component that is part of any salary structure cannot be used, because it is paid each month already.
- One person has a component once in a month, entered by hand or from a file. The database checks it too, so importing a file twice does not pay twice.
- Nobody can enter an input for themselves. A removed input stays in the table with its reason.
- Loss of pay is not stored here. The page reads it live from `server/loss-of-pay.ts` (leave and attendance), so there is one source. While the inputs are closed, HR cannot change loss of pay corrections of that month. Approved leave and attendance can still change the days, so phase 8 must keep the days it used in the run.
- `syncInputs` has no work. An admin chooses which claims go to a month (`sendToPayroll`), the calculation reads loans itself, and the HRMS has no overtime hours to copy.

## Calculation of a month

`Payroll > Months > a month > Calculated salaries`. An admin starts it as often as needed until the payroll is sent for approval. The first calculation creates the run. An HR manager sees only the problems.

- **Jobs.** `startCalculation` in `server/payroll/runs.ts` writes one row in `payroll_jobs` for every 25 people. `after()` starts the work once the answer is sent. A worker takes a job with `FOR UPDATE SKIP LOCKED`, so two servers never calculate the same people together.
- **A stopped server.** A job is locked for two minutes. After that anybody may take it, up to three times. Then the run becomes FAILED, and an admin can start it again. A job replaces the results of its people in one transaction, so doing it twice gives the same result.
- **Who continues the work.** The page asks for the progress every two seconds, and that request also restarts waiting work. `/api/cron/payroll` does the same when no page is open. Call it every 5 minutes with `CRON_SECRET`. `vercel.json` has it only once a day, because a free Vercel plan allows no more. Docker has no scheduler, so set one up outside.
- **One person.** An error of one person becomes a problem of that person and does not stop the others. From the panel of a person only that person is calculated again.
- **Problems.** `BLOCKING` must be solved. `WARNING` can be accepted with a reason, and stays accepted when the same warning comes back.
- **What is kept.** Each result has a copy of its inputs, the lines with the way they were calculated, and a fingerprint. The PAN and the bank account are not in the copy.
- **The month before** must be locked first.

Not there yet: only regular payrolls. April 2027 cannot be calculated until the rule of income tax for 2027-28 is added.

## Comparison with another payroll

`compareRun` and `lib/payroll/compare.ts`, on the page Calculated salaries. It reads the salary sheet of the payroll that the company uses today and shows each difference from one rupee, before or after the approval. Columns are found by the name or the code of a component. Nothing of the file is stored.

## Approval and lock

`server/payroll/decisions.ts`, on the page Calculated salaries. The order is Ready to check > Waits for approval > Approved > Locked.

- **Send.** Any admin, when the inputs are closed and no `BLOCKING` problem is left. Open warnings do not stop it, but both people see how many there are.
- **Compare.** Before it is sent and before it is approved, `changedPeople()` calculates everybody again without saving. If one result or input is different, it is refused and the people are named. So a leave that changes while a payroll waits means: send back, calculate again.
- **Two people.** Only a Super Admin approves, sends back and locks. Neither the person who sent it nor the one who started the last calculation may approve, send back or lock. They can only take it back while it waits. With "One person may approve" they may, and the page shows it.
- **Lock.** Closes the month, writes one row for each person in `tax_ledgers` (the next months of the tax year start from it), and marks the inputs as paid.
- **Unlock.** Super Admin only, with a reason and a sign-in of the last 30 minutes. Refused when a later month was sent, approved or locked, or when a bank payment exists. It removes the tax rows and the salary holds, says how many holds there were, and needs a new approval.
- **Old pages.** Each decision sends the `revision` of the run. An older one is refused.
- **Notices.** Super Admins hear about a payroll that waits. All admins hear about an unlock. The preparer hears about the decision. Notices never contain an amount.

- **Payslips.** An unlock takes the published payslips of that month back. They must be published again after the next lock.

## Payslips

- An admin publishes them after the lock, for all or for one person. Each person gets a notice with a link and without an amount. No email is sent.
- `payslipOf()` in `server/payroll/payslips.ts` gives the data for the page and for the PDF. A person gets only the own published payslip, everything else is "not found". An admin can open every payslip of a locked month, and that is written to the audit log.
- No PDF is stored. It is made each time from the locked result, which cannot change. The design had a stored file; this way there is no copy that can be wrong or leak.
- A component without "Show on the payslip" is added up in the line "Other pay" or "Other deductions", so the totals are right.
- `lib/payroll/fonts` has the Noto fonts (SIL Open Font License) for ₹ and Hindi. Other scripts, such as Tamil, need one more font.

## Tax declarations

`My pay > Income tax` for the person, `Payroll > Tax` for admins. The code is in `server/payroll/declarations.ts`, and the calculation in `lib/payroll/savings.ts`.

- **Dates.** An admin opens the declaration and the proofs, each with a first and a last day. For a person who joins later, open the dates again.
- **Draft.** HR does not see a draft, and payroll does not use it. Once it is sent, every change is sent. Without a declaration the new regime applies.
- **Which amount counts.** Until the last day for proofs, the declared amount. From the month with that day, only what HR accepted. A decision of HR always counts. A changed entry must be checked again.
- **Limits** are in the legal rule `SAVINGS`. The old regime cannot be calculated before the adviser has confirmed it.
- **HRA** needs components with the codes `BASIC` and `HRA`. It is worked out for each month.
- **Own Provident Fund** is added to the investments by itself. For months before payroll started here it is not known, so it is not counted.
- **Earlier employer.** Only HR enters that pay and tax, because it changes the income tax.
- **Proofs** are PDF, JPG or PNG, up to 5 files of 10 MB for each entry.
- Nobody decides about their own entries.
- Both regimes are compared with the same calculation as the salary.

Not there: the Professional Tax as a deduction in the old regime, the employer's NPS, the old regime from 60 years, and a check of the landlord's PAN.

## Claims

`My pay > Claims` for the person and for the manager's team, `Payroll > Claims` for admins. The code is in `server/payroll/claims.ts`.

- **Kinds.** A kind of claim is a component of the type "reimbursement" that no structure uses. Its limit is for one person in one month (the month of the bill).
- **Decision.** The manager or an admin, never the person. They may approve less, with a reason. An admin can correct a decision until the claim is in payroll.
- **Payment.** An admin sends approved claims, and approved travel claims, to an open month. They become inputs. A lock marks them as paid, an unlock takes that back.
- **Once only.** `travel_expenses.payrollInputId` says that payroll has a travel claim. The trigger `travel_expenses_payroll_guard` then refuses every change from outside payroll, so Finance cannot pay it too. A second active input for one claim is refused by `payroll_inputs_source_once`.
- **Taken out.** An input that is removed, or a person without a salary in that month, makes the claim "approved" again.
- Claims are not taxed and do not count as wages. Travel claims need rupees as the currency of the company.
- Bills are PDF, JPG or PNG up to 10 MB, not older than a year.

## Loans and advances

`My pay > Loans` and `Payroll > Loans`. The code is in `server/payroll/loans.ts`, the plan in `lib/payroll/loans.ts`. An advance is a loan with one instalment and no interest.

- **Payroll does not pay the loan out.** An admin pays it from the bank after the approval. Payroll only takes it back.
- **Plan.** Up to 60 equal instalments, with interest on the balance that is left. The last instalment takes the rounding.
- **Low salary.** Only what is left of the salary is taken. The rest stays on its instalment and is taken first in the next month, without more interest. Claims are never used for an instalment.
- **Lock** writes what was taken and the balance, and closes a loan that is paid back. **Unlock** takes that back.
- **Changes.** Pause, start again, money that was paid back outside the salary, new terms. Not while a payroll with this loan waits for approval or lock. If payments are skipped, the interest that the old plan had for those months is added to the first new instalment.
- One open loan and one open advance for each person. Nobody decides for themselves.
- A leaver with an open loan gives a warning in the monthly payroll. The final settlement takes the whole loan back.

Not there: a larger loan on top of an open one, tax on a loan with low interest, and a legal limit on all deductions.

## Arrears

Code: `server/payroll/arrears.ts`, `lib/payroll/arrears.ts`. Page: Payroll > Arrears.

- A finished month never changes. For each month and component we pay: the right amount now, less what was paid. "What was paid" includes earlier arrears for the same month, so nothing is paid twice.
- The amounts come from the same code as the salary (`splitMonth`, `earnedLines`), with today's salaries, unpaid days and last day.
- The difference can be below zero. Then the line is a negative earning, and it is taken back.
- An `ArrearBatch` belongs to one person. Each `ArrearLine` has one input with the source `ARREARS`. The line on the payslip names the earlier month.
- PF, ESI and income tax are calculated in the month of the payment, not for the earlier month.
- One person: up to 12 finished months. Everybody: up to 3.
- A month with arrears cannot be unlocked before the arrears are removed.
- Somebody who already has a final settlement cannot get arrears. Unlock the settlement and calculate it again, or pay outside payroll.

## Leavers

Code: `server/payroll/settlements.ts`, `lib/payroll/settlement.ts`. Page: Payroll > Leavers. People appear when their last day (`exitDate`) is set.

- A final settlement is a payroll run of the type `SETTLEMENT` with one person, in the month of the last day. That month must be open under Months or finished, and the month before must be finished. It can be made final on any day.
- When the monthly payroll has not paid the last month, the settlement has the salary until the last day, and the monthly payroll leaves the person out (`paidMonthly`).
- When the monthly payroll has paid that month, the settlement has only the other parts, and takes back the days after the last day (`salaryPaid`). It then has no PF, ESI or Professional Tax.
- Notice: days x monthly pay / 30. Leave: days x wages / 26. HR can enter another pay of one day.
- HR enters the days of leave. No leave type says yet if it is paid out, and the leave balance does not change.
- Gratuity comes from the legal rule `GRATUITY`. Without a confirmed rule no settlement is possible.
- Loans and advances: everything that is left is due. Interest of later months is not charged (`interestLeft`).
- Approved claims and differences of the last 12 finished months are added automatically.
- Assets that were not returned are not read. HR adds a deduction.
- It is sent, approved, made final and unlocked with the same functions as a month (`decisions.ts`). Every warning needs a reason first, for example when Finance has not signed the clearance.
- The due day is the second working day after the last day, with the holidays of the location.
- If deductions are more than the pay, the calculation stops. The rest must be collected outside payroll.

## Bank payments

Code: `server/payroll/payments.ts`, `lib/payroll/bank-files.ts`. Page: Payroll > Payments.

- **Order.** Locked payroll > an admin makes a payment (`PayoutBatch`) > a Super Admin, another person, releases it > the file is downloaded > somebody records what the bank did. Release, download and a new bank account need a sign-in of the last 30 minutes. None of it works in a sandbox.
- **Who is in it.** Everybody with a net salary above zero who is not in a payment, not on hold, and has an account number and an IFSC code. The page says why somebody is left out.
- **Changed bank details.** The payment keeps a mark of all accounts and amounts (`fileHash`, an HMAC). The release and the download compare it. Each payment also keeps a mark of its own account and IFSC code. The person who releases sees "First payment" or "New account".
- **Who changed it.** A person whose bank details HR changed gets a notice. The admin who changed the account of somebody since the last payment cannot release the payment with that person, unless one person may approve.
- **The file** is made at each download and not stored. After the result is recorded it cannot be downloaded any more.
- **Result.** Paid with the reference of the bank, or failed with a reason. A failed person can be in a new payment. The first result is for the whole payment, because until then its file can be downloaded. After that one person can be corrected, also when money comes back later. Nobody records their own salary as failed.
- **Paid.** The payroll becomes `PAID` when everybody is paid, and `LOCKED` again when a payment comes back. After a release it can never be unlocked: pay a difference as arrears.
- **A bank's own format** is one more entry in `BANK_FORMATS`. The form for a new account always uses `CSV` now, so add a choice there too.

Not there: a payment in cash or by cheque, and reading the answer file of the bank.

## Returns

Code: `server/payroll/returns.ts`, `lib/payroll/returns.ts`. Page: Payroll > Returns.

- The list comes from the locked results: PF, ESI, Professional Tax and welfare fund for each state, income tax each month and each quarter. A row in `statutory_filings` is written only when somebody records it as filed. If the payroll changes later, the page shows both amounts.
- **Files.** PF: the text file with 11 fields (ECR 2.0). ESI: the columns of the template, to copy into the file of the ESI website, which wants .xls. Professional Tax and welfare fund: how many people paid each amount. Income tax: a list with the PAN, not the file for the government's own program.
- A missing UAN or ESI number stops the file and names the people.
- The due days are in `dueDate()`. The layouts and days come from public pages, not from a test on the websites. The adviser must check them.

Not there: the yearly tax certificate (the government's website makes it), and a separate PF file for arrears.

## Reports

Code: `server/payroll/reports.ts`. Page: Payroll > Reports. Salary register, comparison with the month before, legal deductions, income tax of the year, bank statement. They read only locked payrolls, and a final settlement counts in the month of the last day. Each download is in `report_exports` and in the audit log, up to 10 in 10 minutes.

## Accounts and journal

Code: `server/payroll/accounts.ts`, `lib/payroll/journal.ts`. Page: Payroll > Accounts.

- Each line of a payroll has a debit and a credit account. One side is the account "salaries to pay", except for the part of the employer. What is left on that account is the net salary. The mapping is by the code of the line, because PF, tax and loans are no components.
- One journal for each lock. A line without an account stops it. After an unlock the old journal stays and is marked, because it may be in the books already.
- Download as CSV, or as XML for TallyPrime. The accounts must exist in Tally with the same names. The XML follows the public description and was not tried with a real Tally yet.
- The payment from the bank is not booked here, only the salaries.

## Rules in the database

These are in `prisma/migrations/20270117090000_payroll/migration.sql`, and for travel claims in `20270122090000_payroll_claims_loans`. Prisma does not know them, so do not lose them in a later migration.

- A run follows fixed states. The preparer cannot approve it.
- Results cannot change after a run is sent for approval.
- A locked run can be opened again only when it has no payment batch.
- One regular run for each month. A claim is in payroll once. A person is paid once for each run.
- Payments come only from locked runs, with the exact net salary. A sandbox cannot make payments.
- An approved salary and a structure in use cannot change.
- Dates of salaries and legal rules do not overlap.
- One active input for each person, component and month (`payroll_months` migration).
- A journal is finished only when debit equals credit.
- A payment is paid or failed only after its release (`payroll_payments` migration).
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
npx vitest run lib/payroll test/payroll --no-file-parallelism
```

GitHub runs every test of the project for each pull request, on an empty PostgreSQL database (`.github/workflows/ci.yml`). A company day is a day in India: take it from `orgToday()` in tests too, because UTC has another date until 5:30 in the morning.
