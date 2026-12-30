# HR Analytics: specification

What each figure means, where it comes from and how each chart behaves. Layouts are in [screen-by-screen-ui-specification.md](screen-by-screen-ui-specification.md); chart styling is in [chart-visualization-guidelines.md](chart-visualization-guidelines.md).

## 1. Rules for every figure

1. **One rule, one place.** When the app already has a rule (headcount, on leave today, working days, absence, loss of pay), use it. A figure in Analytics must equal the same figure on its own page.
2. **Scope first.** Every figure is worked out only over the people the viewer may see: the whole company for HR, everyone below for a manager, only themselves for an employee.
3. **Period.** The default is the last 30 days. "Now" figures (headcount, pending requests, on leave today) do not follow the period and say "now" or "today".
4. **Compared with.** Period figures show the change from the period of the same length just before. If that period has no data, show no change at all, not 0% or 100%.
5. **Dates** use the company's time zone and the viewer's date format.
6. **Working days** leave out the company's weekend days, company holidays and the holidays of each person's location.
7. **Small groups.** A rate is hidden when it is based on fewer than 10 people. A breakdown of personal attributes (gender, reasons for leaving) is hidden when any group has fewer than 5.
8. **Unknown is shown.** People without a department, location or join date appear as "Not recorded", with a count. They are never dropped in silence.
9. **Freshness.** Each page says "Updated 10:42". Today's figures may be up to 5 minutes old, past days up to one night.

### Shared definitions

| Term | Meaning |
|---|---|
| Headcount on a day | People with joinDate on or before that day, and no exitDate or an exitDate on or after that day |
| Average headcount | (Headcount at the start + headcount at the end) ÷ 2. For more than one month: the average of the month ends |
| Expected at work | A working day for that person, after joining and before leaving, without a full day of approved leave |
| Half-day leave | Counts as 0.5 day of leave and 0.5 expected day |
| Tracks attendance | Checked in at least once in the last 30 days of the period. Others are left out of absence and attendance rates, as on the Loss of pay page |

## 2. Filters

| Filter | Values | Notes |
|---|---|---|
| Period | Last 7, 30 or 90 days, this month, last month, this year, or own dates | At most 12 months for daily charts and 36 for monthly ones |
| Department | Departments with people in scope | Several can be chosen |
| Location | Locations with people in scope | Several |
| Employment type | Full time, part time, contract, intern, consultant | Several |
| Status | Active, on notice, on hold, left | Workforce screen only |
| Reporting manager | Managers in scope. Includes everyone below them | A manager sees only managers below them |
| Designation | Not offered in the first version | It is free text, so one job has several spellings |

- Filters are kept in the address, stay when moving between the analytics screens, and have a "Clear filters" button.
- The server ignores a filter value outside the viewer's scope. It never returns more because of it.
- History charts use **today's** department, location and manager. A note says so: "Uses each person's current department."

## 3. Workforce

#### Cards

| ID | Card | Formula | Availability |
|---|---|---|---|
| WF-01 | Total employees | Count of all employee records in scope | Already supported |
| WF-02 | Active employees (Headcount) | status is ACTIVE, ON_LEAVE or NOTICE_PERIOD | Already supported |
| WF-03 | Inactive employees | status is SEPARATED or ON_HOLD (= WF-01 − WF-02) | Already supported |
| WF-04 | New joiners | joinDate inside the period | Already supported |
| WF-05 | Employees on notice | Resignation date is set and last working day is today or later, or status is NOTICE_PERIOD | Requires backend changes |
| WF-06 | Exited employees | exitDate inside the period | Already supported |
| WF-07 | Employee growth rate | (headcount at end − headcount at start) ÷ headcount at start × 100 | Requires backend changes |
| WF-08 | Retention rate | People employed at the start and still employed at the end ÷ people employed at the start × 100 | Requires backend changes |
| WF-09 | Attrition rate | Exits in the period ÷ average headcount × 100. Yearly rate = that × 365 ÷ days in the period | Requires backend changes |
| WF-10 | Average tenure | Average of (today − joinDate) for active people, in years | Already supported |

#### Charts

| ID | Title on screen | Chart | Shows | From | Click | Availability |
|---|---|---|---|---|---|---|
| WF-C1 | People by department | Donut, max 6 slices + Other; ranked bars when there are more than 6 departments | Slice: department. Value: headcount | WF-02 | Opens the department's people list | Already supported |
| WF-C2 | People by status | Donut | Slice: status. Value: people | WF-01 | Opens the people list with that status | Already supported |
| WF-C3 | Headcount over time | Line | X: month. Y: headcount on the last day | WF-02 | Click a month: joiners and leavers of that month | Requires backend changes |
| WF-C4 | Joiners and leavers | Grouped bars | X: month. Bars: joiners, leavers | WF-04, WF-06 | Click a bar: the people | Already supported |
| WF-C5 | People by location | Horizontal bars, largest first | Y: location. X: headcount | WF-02 | Filters the page by that location | Already supported |
| WF-C6 | How long people have been here | Histogram | X: under 1, 1–2, 2–3, 3–5, 5–10, 10+ years. Y: people | WF-10 | None for managers; HR opens the people list | Already supported |
| WF-C7 | Employment type | Donut | Slice: full time, part time, contract, intern, consultant | WF-02 | Opens the people list | Already supported |
| WF-C8 | Gender | Donut, HR only, only when every slice has 5 or more people | Slice: gender as recorded, plus Not recorded | WF-02 | None, on purpose | Requires backend changes |


#### More detail on the screen

- Table: headcount, joiners, leavers and attrition per department, with the change from the previous period.
- Reasons for leaving (`EX-01`), for HR only.
- People on the bench (`EX-03`), when allocations are used.

## 4. Attendance

#### Cards

| ID | Card | Formula | Availability |
|---|---|---|---|
| AT-01 | Present today | People with a check-in today | Already supported |
| AT-02 | Not checked in / Absent | Today: expected at work, no check-in and no approved leave = Not checked in. Past days: the same = Absent | Already supported |
| AT-03 | On leave today | People with approved leave that covers today | Already supported |
| AT-04 | Late arrivals | Check-in time is after shift start + the grace minutes | Requires backend changes |
| AT-05 | Early check-outs | Check-out time is before shift end − the grace minutes | Requires backend changes |
| AT-06 | Attendance percentage | Days present ÷ days expected × 100. Days expected = working days − holidays − approved leave | Requires backend changes |
| AT-07 | Average working hours | Average hoursWorked of days with a check-out | Already supported |
| AT-08 | Extra hours (overtime) | Hours above the length of the shift, added up | Requires backend changes |
| AT-09 | Regularisation requests | Count of requests to correct attendance | Not currently supported |
| AT-10 | Average daily attendance | People present per working day, averaged | Already supported |

#### Charts

| ID | Title on screen | Chart | Shows | From | Click | Availability |
|---|---|---|---|---|---|---|
| AT-C1 | Daily attendance | Line | X: day. Y: attendance % | AT-06 | Click a day: who was absent | Requires backend changes |
| AT-C2 | Present, absent and on leave | Stacked bars | X: day or week. Parts: present, on leave, absent | AT-01, AT-02, AT-03 | Click a part: the people | Already supported |
| AT-C3 | Attendance by department | Horizontal bars, lowest first | Y: department. X: attendance % | AT-06 | Filters the page by that department | Requires backend changes |
| AT-C4 | Attendance by weekday | Heatmap | X: week. Y: weekday. Colour: attendance % | AT-06 | Hover only | Requires backend changes |
| AT-C5 | Late arrivals over time | Line | X: day or week. Y: late arrivals per 100 check-ins | AT-04 | Click a point: the people | Requires backend changes |
| AT-C6 | How the days were spent | Donut | Slice: present, work from home, on leave, absent | AT-01 to AT-03, EX-02 | None | Already supported |
| AT-C7 | Hours worked per day | Histogram | X: under 4, 4–6, 6–8, 8–9, 9–10, 10+ hours. Y: days | AT-07 | None | Already supported |
| AT-C8 | Extra hours over time | Area | X: week. Y: extra hours | AT-08 | Click a week: totals per department | Requires backend changes |


#### More detail on the screen

- Table: attendance %, absences per 100 expected days, late arrivals and average hours per department.
- Weekday comparison: average attendance for each weekday (from `AT-C4`).
- HR and managers can open a person's own attendance page from a list. There is **no ranking of people** by lateness or absence.
- Location coordinates of check-ins are never used in analytics.

## 5. Leave

#### Cards

| ID | Card | Formula | Availability |
|---|---|---|---|
| LV-01 | Total leave requests | Requests made in the period, without cancelled ones | Already supported |
| LV-02 | Approved requests | APPROVED or AUTO_APPROVED | Already supported |
| LV-03 | Pending requests | PENDING | Already supported |
| LV-04 | Rejected requests | REJECTED | Already supported |
| LV-05 | Leave days taken | Working days of approved leave that fall inside the period | Requires backend changes |
| LV-06 | Average leave days per employee | LV-05 ÷ average headcount | Requires backend changes |
| LV-07 | Leave utilisation | Days used ÷ days given for the year × 100, paid types only | Already supported |
| LV-08 | Average leave balance | Average days that can still be asked for, per person | Already supported |

#### Charts

| ID | Title on screen | Chart | Shows | From | Click | Availability |
|---|---|---|---|---|---|---|
| LV-C1 | Leave by type | Donut, max 6 slices + Other | Slice: leave type. Value: days taken | LV-05 | Filters the page by that type | Requires backend changes |
| LV-C2 | Leave over time | Line | X: month. Y: days taken | LV-05 | Click a month: days per type | Requires backend changes |
| LV-C3 | Leave by department | Horizontal bars | Y: department. X: days per person | LV-06 | Filters the page by that department | Requires backend changes |
| LV-C4 | Requests by answer | Donut | Slice: approved, pending, rejected | LV-02 to LV-04 | Opens Leave > Your team with that filter | Already supported |
| LV-C5 | Leave by weekday | Heatmap | X: month. Y: weekday. Colour: people on leave | LV-05 | Hover only | Requires backend changes |
| LV-C6 | Days left | Bars | X: 0, 1–5, 6–10, 11–15, 16+ days. Y: people | LV-08 | HR and managers: the people | Already supported |
| LV-C7 | Used and left, by type | Stacked horizontal bars | Y: leave type. Parts: used, waiting, left | LV-07 | None | Already supported |


#### More detail on the screen

- Table: requests, days taken, days per person and share approved, per department.
- Season: this year's months against last year's, when both exist.
- The reason and attachment of a leave request are never shown. Sick leave is not shown per person to anybody in analytics.

## 6. Recruitment

**Not available yet:** no screen in the app creates jobs, candidates or applications. The screen shows this and offers the pre-onboarding pipeline, which is real data.

#### Cards

| ID | Card | Formula | Availability |
|---|---|---|---|
| RC-01 | Open positions | Sum of openings of OPEN jobs | Not currently supported |
| RC-02 | Total applicants | Applications in the period | Not currently supported |
| RC-03 | Candidates in pipeline | Applications not hired, rejected or withdrawn | Not currently supported |
| RC-04 | Interviews scheduled | Interviews in the period | Not currently supported |
| RC-05 | Offers released | Applications that reached OFFER | Not currently supported |
| RC-06 | Offers accepted | Applications that reached OFFER_ACCEPTED | Not currently supported |
| RC-07 | Offers rejected | Applications with OFFER_REJECTED | Not currently supported |
| RC-08 | Hiring conversion rate | Hired ÷ applicants × 100 | Not currently supported |
| RC-09 | Average time to hire | Average days from publishing to hired | Not currently supported |
| RC-10 | Pre-onboarding pipeline (offered instead) | People at each stage, from invited to converted | Already supported |

#### Charts

| ID | Title on screen | Chart | Shows | From | Click | Availability |
|---|---|---|---|---|---|---|
| RC-C1 | Recruitment funnel | Funnel | Stages from applied to hired | RC-02 to RC-08 | — | Not currently supported |
| RC-C2 | Applications over time | Area | X: week. Y: applications | RC-02 | — | Not currently supported |
| RC-C3 | Hires by department | Bars | Y: department. X: hires | RC-08 | — | Not currently supported |
| RC-C4 | Where candidates come from | Donut | Slice: source | RC-02 | — | Not currently supported |
| RC-C5 | Interview to offer | Funnel | Interviewed, offered, accepted | RC-04 to RC-06 | — | Not currently supported |
| RC-C6 | Time to hire | Line | X: month. Y: days | RC-09 | — | Not currently supported |
| RC-C7 | Pre-onboarding pipeline (offered instead) | Funnel-style bars | Not sent, invited, filling in, sent to HR, changes asked, ready, converted | RC-10 | Opens Onboarding with that stage | Already supported |


When a recruitment module is built, it needs: jobs with openings, candidates with a source, applications, interviews, **a date for each stage change**, and a hired date.

## 7. Payroll

**Not available yet:** the app has no payroll run, payslip, deduction or PF amount, and nothing fills the pay table. The screen shows this and offers loss of pay days.

#### Cards

| ID | Card | Formula | Availability |
|---|---|---|---|
| PY-01 | Total payroll cost | Sum of all pay for the month | Not currently supported |
| PY-02 | Gross salary | Sum of gross pay | Not currently supported |
| PY-03 | Net salary | Gross − deductions | Not currently supported |
| PY-04 | Total deductions | Sum of deductions | Not currently supported |
| PY-05 | Employer PF contribution | Sum of employer PF | Not currently supported |
| PY-06 | Overtime payments | Sum of overtime pay | Not currently supported |
| PY-07 | Average salary | Average latest CTC of active people | Not currently supported |
| PY-08 | Payroll processing status | Runs by status | Not currently supported |
| PY-09 | Loss of pay days (offered instead) | Unpaid days per month, same rule as Leave > Loss of pay | Already supported |

#### Charts

| ID | Title on screen | Chart | Shows | From | Click | Availability |
|---|---|---|---|---|---|---|
| PY-C1 | Monthly payroll | Line | X: month. Y: cost | PY-01 | — | Not currently supported |
| PY-C2 | Payroll by department | Bars | Y: department. X: cost | PY-01 | — | Not currently supported |
| PY-C3 | Salary distribution | Histogram | X: salary band. Y: people | PY-07 | — | Not currently supported |
| PY-C4 | Parts of the salary | Donut | Slice: basic, HRA, allowances, bonus | PY-02 | — | Not currently supported |
| PY-C5 | Payroll status | Donut | Slice: status | PY-08 | — | Not currently supported |
| PY-C6 | Overtime cost | Area | X: month. Y: cost | PY-06 | — | Not currently supported |
| PY-C7 | Loss of pay days (offered instead) | Bars | X: month. Y: days | PY-09 | Opens Leave > Loss of pay for that month | Already supported |


When pay data exists: only people with the payroll permission see the screen, amounts are always totals of at least 5 people, and opening it is written to the audit log.

## 8. Performance

**Ratings are not available yet.** The screen shows this and offers goals.

#### Cards

| ID | Card | Formula | Availability |
|---|---|---|---|
| PF-01 | Average performance rating | Average final rating | Not currently supported |
| PF-02 | Review completion | Completed ÷ all reviews of the cycle × 100 | Not currently supported |
| PF-03 | Employees due for review | Reviews not completed | Not currently supported |
| PF-04 | High performers | Rating at or above an agreed level | Not currently supported |
| PF-05 | Performance distribution | People per rating | Not currently supported |
| PF-06 | Goals completed (offered instead) | Goals completed ÷ goals due in the period × 100 | Already supported |
| PF-07 | Goals past their due date (offered instead) | Open goals with a due date before today | Already supported |
| PF-08 | People with an active goal (offered instead) | People with an open goal ÷ headcount × 100 | Already supported |

#### Charts

| ID | Title on screen | Chart | Shows | From | Click | Availability |
|---|---|---|---|---|---|---|
| PF-C1 | Ratings | Histogram | X: rating. Y: people | PF-05 | — | Not currently supported |
| PF-C2 | Rating by department | Bars | Y: department. X: average rating | PF-01 | — | Not currently supported |
| PF-C3 | Review completion | Donut | Slice: done, in progress, not started | PF-02 | — | Not currently supported |
| PF-C4 | Ratings over time | Line | X: cycle. Y: average rating | PF-01 | — | Not currently supported |
| PF-C5 | Ratings per department | Heatmap | X: rating. Y: department. Colour: people | PF-05 | — | Not currently supported |
| PF-C6 | Goals by state (offered instead) | Stacked horizontal bars | Y: department. Parts: done, on time, past due | PF-06, PF-07 | Opens Performance > Goals | Already supported |


## 9. Extra figures the data already supports

| ID | Metric | Formula | Shown on |
|---|---|---|---|
| EX-01 | Reasons for leaving | Finished exit interviews per reason | Workforce, HR only |
| EX-02 | Work from home share | Days checked in from home ÷ days present × 100 | Attendance |
| EX-03 | People on the bench | People whose current allocation is bench | Workforce |

## 10. Insights

Short sentences made by fixed rules from the same figures. No AI writes them, so each can be checked. Every insight shows its numbers, its period and a link to its chart.

| Rule | Shown when | Example |
|---|---|---|
| Attendance fell | Attendance % is 3 points or more below the previous period, both with 10 or more working days | "Attendance was 88%, down from 92% in the previous 30 days." |
| Department with more absence | Its absence rate is 1.5 times the company's or more, with 10 or more people | "Support had 9 absences per 100 expected days. The company had 5." |
| More leave asked for | Requests are up 25% or more, and by 5 or more | "42 leave requests, up from 30." |
| Attrition rose | Exits in the last 3 months are at least 3 and more than in the 3 months before | "5 people left in the last 3 months. In the 3 months before, 2 left." |
| Team getting smaller | A department lost 10% or more of its people in 3 months without joiners | "Finance went from 20 to 17 people. Nobody joined." |
| Requests waiting | 5 or more leave requests have waited longer than the company's reminder days | "7 leave requests have waited more than 3 days." |
| Many away soon | On one coming day, 20% or more of a team with 10 or more people has approved leave | "On 14 January, 6 of 24 people in Sales are on leave." |

- At most 5 are shown, the most serious first. When no rule applies: "Nothing unusual in this period."
- An insight says **what** changed, never **why**, and never names a person.
- "A department may need more people" is not an insight. It belongs to Forecasting, with its uncertainty.

## 11. Interactions

| Action | Result |
|---|---|
| Hover, focus or tap a mark | Tooltip with the exact figure, period and share |
| Click a mark | What the *Click* column says. If the viewer may not open it, the mark is not clickable |
| "View as table" on a card | The same data as a table, for screen readers and copying |
| Click a card with a figure | Goes to its chart or list |
| Change a filter | The page updates and keeps the old figures, dimmed, until the new ones arrive |

## 12. Export

- **CSV** of any table or chart, through the export code that exists: at most 5,000 rows, 10 downloads per 10 minutes, an audit entry each time, and protection against formulas in cells.
- The file has the filters and the period in its name, and holds the same people as the screen.
- **PDF or print:** the browser's print of the page in the first version. A designed PDF is a later option.
- Employees cannot export. Managers can export their team's totals.

## 13. Who sees what

| Screen | Super Admin | HR Admin | HR Manager | Manager | Employee |
|---|---|---|---|---|---|
| A1 Overview | Company | Company | Company | Team | No |
| A2 Workforce | Company | Company | Company | Team | No |
| A3 Attendance | Company | Company | Company | Team | No |
| A4 Leave | Company | Company | Company | Team | No |
| A5 Recruitment | Company | Company | Company | No | No |
| A6 Payroll | Company | If given | If given | No | No |
| A7 Performance | Company | Company | Company | Team | No |
| P1 My analytics | Own | Own | Own | Own | Own |

The full rules are in [role-permission-matrix.md](role-permission-matrix.md).
