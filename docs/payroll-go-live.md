# Payroll: trial months and go-live

For the admins who start payroll. The plan: calculate two real months here next to the present payroll, until both give the same result to the rupee. Only then pay from here. Example: February and March 2027 as trial months, April 2027 as the first real one.

## Before the trial

- [ ] The database changes ran on the online database (`npx prisma migrate deploy`), and a backup exists.
- [ ] `PROFILE_ENCRYPTION_KEY` and `CRON_SECRET` are set. Keep a safe copy of the encryption key: without it nobody can open the bank details.
- [ ] Something calls `/api/cron/payroll` every 5 minutes (docs/payroll.md, Calculation of a month).
- [ ] The payroll adviser answered docs/payroll-adviser-check.md, and a Super Admin confirmed each legal rule under Payroll > Settings.
- [ ] The income tax rule for 2027-28 is added and confirmed. Without it April 2027 cannot be calculated.
- [ ] An HR Admin who prepares and a Super Admin who approves, each with their own account. A second Super Admin is needed when a Super Admin prepares something or is paid here, because nobody approves their own work or salary.
- [ ] Each person has a location with a state, gender, date of birth, join date, PAN, UAN, bank account and IFSC code.
- [ ] Each person has an approved salary. Import the income and tax since April under Payroll > Tax.

## Each trial month

1. Open the month and enter the one-time pay and deductions that the present payroll has.
2. Calculate, and solve what the page lists.
3. Press **Compare with the old payroll** and choose the salary sheet of the present payroll (.csv or .xlsx). It needs the employee code and the net salary. Add gross, deductions and each component, so a wrong amount cannot hide behind another one.
4. Find the reason for each difference. Correct the salary, the input or the setting here, or note that the old payroll was wrong. Calculate and compare again.
5. When everybody matches: close the inputs, send, approve and lock. The next month needs this one.

In a trial month do **not**:

- publish payslips
- make a bank payment, or file a return from here
- send claims, travel claims or arrears to payroll, or start a loan. A locked month marks them as paid.

The sheet is not saved. The audit log keeps who compared, when, and how many people matched, without amounts.

## The first real month

- [ ] Both trial months match, and every accepted difference has a written reason.
- [ ] The bank accepted a test file with one small payment.
- [ ] The PF and ESI websites accepted the files, or the adviser files in another way.
- [ ] The accountant imported a journal into a copy of the Tally company.
- [ ] In the first payment everybody is marked "First payment". Compare the account numbers with a bank document before the release.
- [ ] The present payroll stays ready for one more month.
