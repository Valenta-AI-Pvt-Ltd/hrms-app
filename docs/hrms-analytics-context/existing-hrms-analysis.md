# Existing HRMS: analysis

How the app works today, what data it has, and what that means for Analytics and Forecasting. Everything here was read from the code and the database schema.

## 1. Overview

| Area | What is used |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, one codebase for frontend and backend |
| Database | PostgreSQL through Prisma 6. The README describes a Neon database |
| Sign-in | Auth.js (next-auth 5) with email and password; the session is a signed cookie |
| Styling | Tailwind CSS 4, icons from Lucide |
| Checks on input | Zod |
| Files | Local disk, S3 or Azure Blob, chosen by a setting |
| AI | Anthropic SDK, for the HR assistant only |
| Tests | Vitest, with separate tests against a real database |
| Charts | **No chart library.** The few charts are drawn by hand with SVG or plain bars |
| Machine learning | **None.** No Python service, no job queue |

## 2. Frontend

- **Addresses:** every page is under the company's short name: `/{company}/people`, `/{company}/leave`, and so on.
- **Shell:** a dark sidebar on the left (a slide-out menu on phones and tablets), and a top bar with breadcrumbs, quick add, notifications and the user menu. Content is at most 1920 px wide.
- **Sidebar:** groups named Workspace, People, Time, Performance, Culture, Operations, Intelligence and Settings. *Analytics* is under *Intelligence* and is shown to Super Admin, HR Admin and HR Manager only.
- **Data loading:** pages are rendered on the server, and they call functions in `server/` directly. There is no general JSON API and no client data library. Changes are made with server actions. JSON routes exist only for files, exports, the assistant, scheduled jobs and a few lookups.
- **Filters** are kept in the address (`?department=Sales&location=Pune`), so a filtered page can be shared or reloaded.
- **State:** mostly React's own. Zustand is installed but not used.
- **Dark mode:** not supported.

### Pages close to this project

| Page | What it shows | Who |
|---|---|---|
| Analytics | "Coming soon" | Super Admin, HR Admin, HR Manager |
| Employees > Dashboard | Headcount, working today, on leave, yet to check in, approvals, people by department | Managers and HR |
| Employees > Reports | Availability donut, locations, alerts, recent exits, CSV download. Lists leave, attendance, time and performance reports as planned | Managers and HR |
| Leave > Loss of pay | Unpaid days per person and month | Everyone, limited to who they may see |
| Attendance | A person's days as timeline, table or calendar | Everyone, own data |
| Performance | Goals. Reviews say "coming soon" | Everyone |

**Found during the audit:** *Employees > Reports*, and its CSV download, show the **whole company** to a Manager, not only their team: availability, locations, and the names of people who left. This was not changed. The new modules must not copy it, and it should be decided whether to correct it ([decision 6](product-requirements.md#8-decisions-needed)).

## 3. Backend

- **Layers:** a page or action calls a function in `server/` (the service), which uses Prisma. Pure rules without a database are in `lib/` and have unit tests. There is no separate repository layer. New code should follow this.
- **Errors:** a message meant for people is a `UserError`; anything else is logged on the server and shown as a general message.
- **Limits:** `lib/rate-limit.ts` counts calls in the memory of one server. With several servers, each counts for itself.
- **Exports:** `lib/export.ts` gives every CSV download the same role check, a limit of 10 downloads per 10 minutes, at most 5,000 rows, and an audit entry. CSV is the only format.
- **Scheduled jobs:** two addresses under `/api/cron`, protected by a secret and called from outside: attendance alerts (every 15 minutes) and conversions of candidates (once a day). There is no queue and no worker process.
- **Caching:** within one page load only. Nothing is cached between requests.
- **Dates:** days are stored as plain dates. "Today" comes from the company's time zone (`lib/dates.ts`), and people can choose their own date format.

## 4. Sign-in, companies and access

- **Company isolation:** nearly every table has `orgId`. `requireActor()` in `lib/access.ts` reads the person, company and role from the database on every request. Every query must filter on that `orgId`.
- **Roles:** `SUPER_ADMIN`, `HR_ADMIN`, `HR_MANAGER`, `MANAGER`, `EMPLOYEE`, one per user.
- **Permissions:** `lib/rbac.ts` lists permissions such as `analytics:read` and has a `hasPermission()` function, but **nothing uses it**. Pages and services check the role itself.
- **Plan features:** `lib/tenant` has a feature called `analytics_advanced` for the Growth and Enterprise plans, but the check is not used anywhere either.
- **Who a manager sees:** it comes from the reporting line (`Employee.managerId`), not from the department. Two versions are in use: *everyone below* (attendance outside the office, loss of pay) and *direct reports only* (leave approvals, goals). A person can also be the head of a department, but that gives no access today.
- **Audit log:** `lib/audit.ts` records changes and exports, with who did it. Viewing a page is not recorded, except for sensitive items such as bank details.

## 5. Modules

| Module | State | Useful for analytics? |
|---|---|---|
| Employees, departments, locations, reporting line | In use | Yes |
| Attendance: one check-in and one check-out a day, office or home, optional office area | In use | Yes |
| Leave: requests, balances, holidays, comp off, work from home, loss of pay | In use | Yes |
| Timesheets, time logs, projects | In use | Possible later |
| Pre-onboarding: invite, form, documents, conversion to employee | In use | Yes, as a pipeline |
| Offboarding, clearance, exit interviews | In use | Yes |
| Allocations: full time, part time or bench per service line | In use | Yes, if kept up to date |
| Goals | In use | Yes |
| Travel, help desk, HR requests, IT assets, documents | In use | Outside this project |
| Recruitment: jobs, candidates, applications, interviews | **Tables only** | No |
| Pay: compensation, salary bands, merit cycles | **Tables only** | No |
| Performance reviews, review cycles, peer feedback | **Tables only** | No |
| Learning, engagement surveys | **Tables only** | No |
| Payroll runs, payslips, PF amounts, deductions | **Do not exist** | No |

## 6. Database models

| Topic | Models | Notes |
|---|---|---|
| People | `Employee`, `EmployeeProfile`, `Department`, `Location` | Join date, exit date, status, employment type, gender (free text), shift (free text). `designation` is free text, so grouping by it is unreliable |
| Attendance | `AttendanceRecord`, `AttendanceAlert` | One row per person and day, unique. Hours are check-out minus check-in |
| Leave | `LeaveType`, `LeaveRequest`, `LeaveBalance`, `LeaveCredit`, `WfhRequest`, `Holiday` | Holidays can belong to one location |
| Loss of pay | `LopAdjustment` | The rest is worked out from attendance and leave |
| Leaving | `Employee.exitDate`, `ExitInterview`, `Clearance` | The older `OffboardingCase` table is not used |
| Joining | `Joiner` and its child tables | Stages from invite to converted |
| Goals | `Goal`, `GoalUpdate` | |
| Work | `Allocation`, `Project`, `TimeLog`, `Timesheet` | |
| Changes | `AuditLog` | Holds old and new values of employee edits |

### Useful indexes that exist

`employees (orgId, status)`, `employees (managerId)`, `attendance_records (orgId, date)`, `leave_requests (orgId, status, fromDate)`, `exit_interviews (orgId, separationDate)`.

### What the database does not keep

- **No history of department, location, manager, status or employment type.** Only today's value is stored. Old values are in the audit log for edits made in the app, which is not a safe base for charts. So "headcount by department last year" can only be shown with today's departments.
- **No daily snapshot of the workforce.** Starting one early is the most valuable step for later forecasting.
- **Rehiring removes the exit date**, so that exit disappears from past figures.
- **No late, early or overtime rule, and no request to correct attendance.** The column `isRegularised` exists, but nothing sets it.
- **No date for each stage of a job application**, only the latest status.
- **No pay data that is filled in.**

## 7. Data availability matrix

One row for each requested figure. *Permission* uses the names proposed in [role-permission-matrix.md](role-permission-matrix.md).

#### Workforce

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| WF-01 | Total employees | `Employee` | status | Count of all employee records in scope | Already supported | Includes people who left. Always show next to Active | analytics.workforce.view | Yes |
| WF-02 | Active employees (Headcount) | `Employee` | status | status is ACTIVE, ON_LEAVE or NOTICE_PERIOD | Already supported | Same rule as the Employees page, so both pages show one number | analytics.workforce.view | Yes |
| WF-03 | Inactive employees | `Employee` | status | status is SEPARATED or ON_HOLD (= WF-01 − WF-02) | Already supported | No screen sets ON_HOLD today | analytics.workforce.view | Yes |
| WF-04 | New joiners | `Employee` | joinDate | joinDate inside the period | Already supported | Records without a join date are missed | analytics.workforce.view | Yes |
| WF-05 | Employees on notice | `Employee`, `EmployeeProfile` | status; resignationDate, lastWorkingDay | Resignation date is set and last working day is today or later, or status is NOTICE_PERIOD | Requires backend changes | No screen sets the NOTICE_PERIOD status. The two dates are filled by hand by HR | analytics.workforce.view | Partly: depends on HR filling the dates |
| WF-06 | Exited employees | `Employee` | exitDate | exitDate inside the period | Already supported | Rehiring a person clears their exitDate, so that exit disappears. The employee import does not bring in people who left | analytics.workforce.view | Yes, from the day exits are recorded in the app |
| WF-07 | Employee growth rate | `Employee` | joinDate, exitDate | (headcount at end − headcount at start) ÷ headcount at start × 100 | Requires backend changes | Past headcount is too low if people who left before go-live were never entered | analytics.workforce.view | Yes, with a note about the start date |
| WF-08 | Retention rate | `Employee` | joinDate, exitDate | People employed at the start and still employed at the end ÷ people employed at the start × 100 | Requires backend changes | Same as WF-07 | analytics.workforce.view | Yes, with a note |
| WF-09 | Attrition rate | `Employee` | exitDate | Exits in the period ÷ average headcount × 100. Yearly rate = that × 365 ÷ days in the period | Requires backend changes | Same as WF-07. Hide the rate when average headcount is under 10 | analytics.workforce.view | Yes, with a note |
| WF-10 | Average tenure | `Employee` | joinDate | Average of (today − joinDate) for active people, in years | Already supported | Skips people without a join date; show how many | analytics.workforce.view | Yes |

#### Attendance

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| AT-01 | Present today | `AttendanceRecord` | date, checkIn | People with a check-in today | Already supported | The same figure as Working today on the Employees page | analytics.attendance.view | Yes |
| AT-02 | Not checked in / Absent | `AttendanceRecord`, `LeaveRequest`, `Holiday` | checkIn; leave dates; holidays | Today: expected at work, no check-in and no approved leave = Not checked in. Past days: the same = Absent | Already supported | Never call someone absent before the day is over. Some people never check in; the loss of pay rules skip them | analytics.attendance.view | Yes |
| AT-03 | On leave today | `LeaveRequest` | status, fromDate, toDate | People with approved leave that covers today | Already supported | — | analytics.attendance.view | Yes |
| AT-04 | Late arrivals | `AttendanceRecord`, `Employee` | checkIn; shiftTimings | Check-in time is after shift start + the grace minutes | Requires backend changes | Shift is free text ("9:00 AM To 6:00 PM"). Missing or unreadable text counts as 9:30 to 18:30. There is no late rule yet | analytics.attendance.view | Yes, after you choose the grace minutes |
| AT-05 | Early check-outs | `AttendanceRecord`, `Employee` | checkOut; shiftTimings | Check-out time is before shift end − the grace minutes | Requires backend changes | Same as AT-04. Half-day leave must be left out | analytics.attendance.view | Yes, after you choose the grace minutes |
| AT-06 | Attendance percentage | `AttendanceRecord`, `LeaveRequest`, `Holiday` | date, checkIn | Days present ÷ days expected × 100. Days expected = working days − holidays − approved leave | Requires backend changes | Leave does not lower the percentage. People who never check in are left out | analytics.attendance.view | Yes |
| AT-07 | Average working hours | `AttendanceRecord` | hoursWorked | Average hoursWorked of days with a check-out | Already supported | Check-out minus check-in, so breaks are included. A day without a check-out has no hours | analytics.attendance.view | Yes |
| AT-08 | Extra hours (overtime) | `AttendanceRecord`, `Employee` | hoursWorked; shiftTimings | Hours above the length of the shift, added up | Requires backend changes | The app has no overtime rule, approval or pay. Call it Extra hours | analytics.attendance.view | Partly: hours only, not approved overtime |
| AT-09 | Regularisation requests | — | isRegularised exists but nothing sets it | Count of requests to correct attendance | Not currently supported | There is no regularisation screen or request | analytics.attendance.view | No |
| AT-10 | Average daily attendance | `AttendanceRecord` | date, checkIn | People present per working day, averaged | Already supported | Leaves out weekends and holidays per location | analytics.attendance.view | Yes |

#### Leave

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| LV-01 | Total leave requests | `LeaveRequest` | createdAt | Requests made in the period, without cancelled ones | Already supported | — | analytics.leave.view | Yes |
| LV-02 | Approved requests | `LeaveRequest` | status | APPROVED or AUTO_APPROVED | Already supported | — | analytics.leave.view | Yes |
| LV-03 | Pending requests | `LeaveRequest` | status | PENDING | Already supported | Pending now, whatever the period | analytics.leave.view | Yes |
| LV-04 | Rejected requests | `LeaveRequest` | status | REJECTED | Already supported | — | analytics.leave.view | Yes |
| LV-05 | Leave days taken | `LeaveRequest`, `Holiday` | fromDate, toDate, half days | Working days of approved leave that fall inside the period | Requires backend changes | Leave over two months must be split by day. The app already has this day rule for loss of pay | analytics.leave.view | Yes |
| LV-06 | Average leave days per employee | `LeaveRequest`, `Employee` | as LV-05 | LV-05 ÷ average headcount | Requires backend changes | Same as LV-05 | analytics.leave.view | Yes |
| LV-07 | Leave utilisation | `LeaveBalance` | allocated, carried, adjusted, creditUsed, creditLeft, used | Days used ÷ days given for the year × 100, paid types only | Already supported | Balance rows are made the first time they are needed, so some people may have none yet. Half-yearly and monthly types grow during the year | analytics.leave.view | Yes, for the current leave year |
| LV-08 | Average leave balance | `LeaveBalance` | as LV-07, pending | Average days that can still be asked for, per person | Already supported | Same as LV-07 | analytics.leave.view | Yes |

#### Recruitment

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| RC-01 | Open positions | `JobPosting` | status, openings | Sum of openings of OPEN jobs | Not currently supported | Table exists; no screen fills it | analytics.recruitment.view | No |
| RC-02 | Total applicants | `Application` | createdAt | Applications in the period | Not currently supported | Table exists; nothing fills it | analytics.recruitment.view | No |
| RC-03 | Candidates in pipeline | `Application` | status | Applications not hired, rejected or withdrawn | Not currently supported | Table exists; nothing fills it | analytics.recruitment.view | No |
| RC-04 | Interviews scheduled | `Interview` | scheduledAt | Interviews in the period | Not currently supported | Table exists; nothing fills it | analytics.recruitment.view | No |
| RC-05 | Offers released | `Application` | status | Applications that reached OFFER | Not currently supported | Also needs a date for each stage; only the latest status is kept | analytics.recruitment.view | No |
| RC-06 | Offers accepted | `Application` | status | Applications that reached OFFER_ACCEPTED | Not currently supported | Same as RC-05 | analytics.recruitment.view | No |
| RC-07 | Offers rejected | `Application` | status | Applications with OFFER_REJECTED | Not currently supported | Same as RC-05 | analytics.recruitment.view | No |
| RC-08 | Hiring conversion rate | `Application` | status | Hired ÷ applicants × 100 | Not currently supported | Same as RC-05 | analytics.recruitment.view | No |
| RC-09 | Average time to hire | `JobPosting`, `Application` | publishedAt; hired date is missing | Average days from publishing to hired | Not currently supported | No hired date exists | analytics.recruitment.view | No |
| RC-10 | Pre-onboarding pipeline (offered instead) | `Joiner` | stage, joiningDate, linkSentAt, submittedAt, convertedAt | People at each stage, from invited to converted | Already supported | Starts after the offer is accepted. It is not recruitment and must not be called that | analytics.recruitment.view | Yes |

#### Payroll

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| PY-01 | Total payroll cost | — | none | Sum of all pay for the month | Not currently supported | There is no payroll run or payslip in the app | analytics.payroll.view | No |
| PY-02 | Gross salary | `CompensationRecord` | ctc, basic, hra, allowances | Sum of gross pay | Not currently supported | Table exists; no screen fills it. CTC is not gross pay | analytics.payroll.view | No |
| PY-03 | Net salary | — | none | Gross − deductions | Not currently supported | No deductions are stored | analytics.payroll.view | No |
| PY-04 | Total deductions | — | none | Sum of deductions | Not currently supported | No deductions are stored | analytics.payroll.view | No |
| PY-05 | Employer PF contribution | — | none | Sum of employer PF | Not currently supported | Only the PF number is stored, encrypted | analytics.payroll.view | No |
| PY-06 | Overtime payments | — | none | Sum of overtime pay | Not currently supported | No overtime rule or pay rate | analytics.payroll.view | No |
| PY-07 | Average salary | `CompensationRecord` | ctc, effectiveDate | Average latest CTC of active people | Not currently supported | Table exists; no screen fills it | analytics.payroll.view | No |
| PY-08 | Payroll processing status | — | none | Runs by status | Not currently supported | There is no payroll run | analytics.payroll.view | No |
| PY-09 | Loss of pay days (offered instead) | `AttendanceRecord`, `LeaveRequest`, `LopAdjustment` | as the Loss of pay page | Unpaid days per month, same rule as Leave > Loss of pay | Already supported | Days only, no money. Slow for many months at once; needs a stored monthly summary | analytics.attendance.view | Yes |

#### Performance

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| PF-01 | Average performance rating | `PerformanceReview2` | finalRating | Average final rating | Not currently supported | Table exists; the Reviews tab says coming soon | analytics.performance.view | No |
| PF-02 | Review completion | `PerformanceReview2`, `ReviewCycle` | status | Completed ÷ all reviews of the cycle × 100 | Not currently supported | Same as PF-01 | analytics.performance.view | No |
| PF-03 | Employees due for review | `PerformanceReview2` | status | Reviews not completed | Not currently supported | Same as PF-01 | analytics.performance.view | No |
| PF-04 | High performers | `PerformanceReview2` | finalRating | Rating at or above an agreed level | Not currently supported | Same as PF-01. The level must be agreed | analytics.performance.view | No |
| PF-05 | Performance distribution | `PerformanceReview2` | finalRating | People per rating | Not currently supported | Same as PF-01 | analytics.performance.view | No |
| PF-06 | Goals completed (offered instead) | `Goal` | completedAt, dueDate | Goals completed ÷ goals due in the period × 100 | Already supported | Goals are set by each person, so this is not a rating | analytics.performance.view | Yes |
| PF-07 | Goals past their due date (offered instead) | `Goal` | dueDate, completedAt | Open goals with a due date before today | Already supported | Goals without a due date are left out | analytics.performance.view | Yes |
| PF-08 | People with an active goal (offered instead) | `Goal` | employeeId, completedAt | People with an open goal ÷ headcount × 100 | Already supported | — | analytics.performance.view | Yes |

#### Extra metrics the data already supports

| ID | Metric | Where the data is | Columns | Formula | Availability | Data quality | Permission | Possible today? |
|---|---|---|---|---|---|---|---|---|
| EX-01 | Reasons for leaving | `ExitInterview` | reason, separationDate, draft | Finished exit interviews per reason | Already supported | Hide a reason with fewer than 5 answers from anyone outside HR. Comments are never shown in analytics | analytics.workforce.view | Yes |
| EX-02 | Work from home share | `AttendanceRecord` | status = wfh | Days checked in from home ÷ days present × 100 | Already supported | — | analytics.attendance.view | Yes |
| EX-03 | People on the bench | `Allocation` | status, startDate, endDate, draft | People whose current allocation is bench | Already supported | Only useful if allocations are kept up to date | analytics.workforce.view | Yes |

### Summary

| Availability | Figures | Charts |
|---|---|---|
| Already supported | 25 | 15 |
| Requires backend changes | 10 | 11 |
| Not currently supported | 23 | 17 |
| **Total** | **58** | **43** |

No figure in this list needs *new database fields* to show a first version. New storage is needed for history (snapshots) and for forecasts. *Requires additional historical data* applies to the forecasts; see [forecasting-dashboard-specification.md](forecasting-dashboard-specification.md#3-how-much-history-each-forecast-needs).

## 8. Open pull requests that matter

- **Sandbox (PR #68)** adds hidden company copies with made-up people. After it is merged, every scheduled job, snapshot and forecast that goes over all companies must leave out companies where `sandboxOfId` is set.
- **Email templates (PR #67)** adds one place for all emails. Scheduled report emails, if wanted later, should use it.

## 9. Technical limits

1. **Hosting for training is not decided.** Nothing in the repository says for certain where the app runs. On a serverless host, long training is cut off, and there is no Python.
2. **No job queue.** A "Run forecast" button needs a stored request that a scheduled job picks up.
3. **Heavy calculations.** Absence and loss of pay are worked out per person and day. One month for the whole company is fine; twelve months on every page view is not. A stored daily summary is needed.
4. **Shift is free text.** Late and early figures are only as good as that text.
5. **Memory-based limits and no shared cache.**
6. **Two versions of "my team"** exist today, so the new modules must state which one they use. We propose *everyone below*.

## 10. Check how much history your company has

We looked only at the code and at a demo database, never at live data. This query counts rows and dates, without names. Run it on the live database and send us the result; it decides which forecasts can start.

```sql
-- Read only. Counts and dates only, no names. Replace the slug.
WITH o AS (SELECT id FROM organizations WHERE slug = 'your-company-slug')
SELECT 'employees: all / left' AS what, count(*)::text || ' / ' || count(*) FILTER (WHERE status = 'SEPARATED')::text AS amount, min("joinDate")::date::text AS first, max("joinDate")::date::text AS last FROM employees WHERE "orgId" IN (SELECT id FROM o)
UNION ALL SELECT 'employees without a join date', count(*)::text, NULL, NULL FROM employees WHERE "orgId" IN (SELECT id FROM o) AND "joinDate" IS NULL
UNION ALL SELECT 'employees without department / location / gender', count(*) FILTER (WHERE "departmentId" IS NULL)::text || ' / ' || count(*) FILTER (WHERE "locationId" IS NULL)::text || ' / ' || count(*) FILTER (WHERE coalesce(gender, '') = '')::text, NULL, NULL FROM employees WHERE "orgId" IN (SELECT id FROM o) AND status <> 'SEPARATED'
UNION ALL SELECT 'exits with a date', count(*)::text, min("exitDate")::date::text, max("exitDate")::date::text FROM employees WHERE "orgId" IN (SELECT id FROM o) AND "exitDate" IS NOT NULL
UNION ALL SELECT 'exit interviews', count(*)::text, min("separationDate")::text, max("separationDate")::text FROM exit_interviews WHERE "orgId" IN (SELECT id FROM o) AND NOT draft
UNION ALL SELECT 'attendance days (distinct dates)', count(DISTINCT date)::text, min(date)::text, max(date)::text FROM attendance_records WHERE "orgId" IN (SELECT id FROM o)
UNION ALL SELECT 'approved leave requests', count(*)::text, min("fromDate")::date::text, max("fromDate")::date::text FROM leave_requests WHERE "orgId" IN (SELECT id FROM o) AND status IN ('APPROVED', 'AUTO_APPROVED')
UNION ALL SELECT 'time logs', count(*)::text, min(date)::text, max(date)::text FROM time_logs WHERE "orgId" IN (SELECT id FROM o)
UNION ALL SELECT 'pre-onboarding candidates', count(*)::text, min("createdAt")::date::text, max("createdAt")::date::text FROM joiners WHERE "orgId" IN (SELECT id FROM o)
UNION ALL SELECT 'job postings / pay records / reviews', (SELECT count(*) FROM job_postings WHERE "orgId" IN (SELECT id FROM o))::text || ' / ' || (SELECT count(*) FROM compensation_records WHERE "orgId" IN (SELECT id FROM o))::text || ' / ' || (SELECT count(*) FROM performance_reviews_v2 WHERE "orgId" IN (SELECT id FROM o))::text, NULL, NULL;
```

| Result | What it means |
|---|---|
| Exits start much later than the first join date | Older headcount and attrition are incomplete |
| Fewer than 60 attendance days | No attendance forecast yet |
| Fewer than 24 months of leave | No monthly leave forecast yet |
| The last row is `0 / 0 / 0` | Recruitment, payroll and review analytics stay "not available yet" |
