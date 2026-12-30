# Product requirements

## 1. Why

HR and managers can see today's situation in several places in the app, but not how it changes over time, how teams compare, or what is coming. They now count in spreadsheets.

**Goals**

1. Answer the common HR questions in under a minute, without a spreadsheet.
2. Show one number for one question everywhere in the app.
3. Warn early: rising absence, more people leaving, many people away on the same day.
4. Help plan the next months, with honest uncertainty.
5. Never show anyone data they may not see.

**Not goals:** a tool to build your own reports, tracking of single people, decisions made by a model, financial figures that are not HR data, and building the missing recruitment, payroll or review modules.

## 2. Users

| Person | Role | Wants to know | Comes |
|---|---|---|---|
| Head of HR or owner | `SUPER_ADMIN` | Is the company growing? Why do people leave? What will we need? | Weekly, before meetings |
| HR lead | `HR_ADMIN` | Which teams have a problem? What do I report this month? | Several times a week |
| HR executive | `HR_MANAGER` | Who is away? Which requests wait? How is attendance? | Daily |
| Team lead | `MANAGER` | Is my team complete? Who is away next week? | Daily, for a minute |
| Employee | `EMPLOYEE` | How much leave do I have left? What do my hours look like? | Now and then, often by phone |

## 3. Journeys

**Monthly report (HR lead).** Opens Analytics, chooses *Last month*, reads the cards and insights, sees that absence in Support is high, opens Attendance with that filter, exports the table, and puts it in the report.

**Planning next quarter (head of HR).** Opens Forecasting, looks at headcount for 90 days, reads how accurate it has been, adds "10 people in April" as a scenario, saves it as "Plan B", and compares both.

**Before planning a release (team lead).** Opens Analytics, sees only their team, checks attendance and who has approved leave in the coming two weeks.

**Own situation (employee, phone).** Opens My analytics, sees attendance this month, days of leave left, and coming approved leave.

**A new customer (head of HR).** Opens Forecasting in the first month. Sees "You have 1 of 12 months", what is counted, and when it may be ready. Attendance needs only 60 working days, so that comes first.

## 4. Functional requirements

*Must* is the first release, *Should* follows soon after, *Later* waits for data or a decision.

### Analytics

| ID | Requirement | Priority |
|---|---|---|
| AN-1 | Overview with the main figures, main charts and insights | Must |
| AN-2 | Workforce, Attendance and Leave screens with the supported figures | Must |
| AN-3 | Filters for period, department, location, employment type and manager, kept in the address | Must |
| AN-4 | Change compared with the previous period | Must |
| AN-5 | Each chart also as a table | Must |
| AN-6 | CSV export with audit entry | Must |
| AN-7 | Insights by fixed rules | Must |
| AN-8 | My analytics for every person with an employee record | Must |
| AN-9 | Opening a chart to see what is behind it | Should |
| AN-10 | Goals, pre-onboarding pipeline, loss of pay days | Should |
| AN-11 | Print layout | Should |
| AN-12 | Settings: minutes before an arrival counts as late, history start date | Should |
| AN-13 | Recruitment, payroll and rating figures | Later: no data |
| AN-14 | Report by email on a schedule | Later |

### Forecasting

| ID | Requirement | Priority |
|---|---|---|
| FO-1 | Daily snapshot of the workforce | Must, and as early as possible |
| FO-2 | Check of the data, with a clear "not enough data yet" | Must |
| FO-3 | Headcount and attendance forecast with ranges | Must, when the data allows |
| FO-4 | Leave and attrition forecast | Should, when the data allows |
| FO-5 | Automatic choice of method, tested on past data | Must |
| FO-6 | Explanation in plain words | Must |
| FO-7 | Scenarios for hiring, attrition and attendance | Should |
| FO-8 | History, and forecast against actual | Must |
| FO-9 | Scheduled and manual runs in the background | Must |
| FO-10 | Warning when a forecast gets worse | Should |
| FO-11 | Recruitment and payroll forecast | Later: no data |
| FO-12 | ARIMA, XGBoost, Prophet | Later: needs more data and a Python service |
| FO-13 | Risk score per employee | Not recommended |

### By role

- **Super Admin:** everything, including forecast settings and the payroll permission.
- **HR Admin:** everything except forecast settings; pay only if given.
- **HR Manager:** company analytics and forecasts, scenarios; no manual runs.
- **Manager:** the same analytics screens limited to the team; no recruitment, pay, gender, notice or reasons for leaving.
- **Employee:** My analytics only.

## 5. Quality requirements

| Area | Requirement |
|---|---|
| Speed | A page with stored summaries is ready in 2 seconds for a company of 1,000 people; a filter change in 1 second |
| Load | Grouping happens in the database. No query per person. Past days come from stored summaries |
| Freshness | Today: at most 5 minutes old. Past days: updated every night, and again when leave or attendance for them changes |
| Security | Checked in the page, the API and the query; see [role-permission-matrix.md](role-permission-matrix.md) |
| Privacy | Small groups hidden; no health details; no coordinates; no ranking of people |
| Accessibility | WCAG 2.2 AA: keyboard, screen reader, contrast, never colour alone |
| Devices | From 360 px phones to 1920 px screens |
| Language | Simple English, as in the rest of the app |
| Correctness | Each formula has tests; each shared figure is tested against its own page |
| Honesty | No figure without a source; missing data is named |

## 6. How we know it works

- HR makes the monthly report without a spreadsheet.
- At least 60% of HR users and 40% of managers open Analytics each week after 2 months.
- No difference is reported between Analytics and another page.
- After 6 months, real values were inside the 80% range in about 8 of 10 cases.
- No case of someone seeing data outside their scope.

## 7. Suggested order

1. **Foundation:** access function, daily snapshot, stored summaries, chart components.
2. **Analytics:** Overview, Workforce, Attendance, Leave, My analytics, export, insights.
3. **Real alternatives:** goals, pre-onboarding, loss of pay.
4. **Forecasting:** data check, headcount, attendance, history, then leave, attrition and scenarios.
5. **When their modules exist:** recruitment, payroll, ratings.

The snapshot is first on purpose: it collects the history that forecasting needs while the rest is being built.

## 8. Decisions needed

| # | Question | We recommend | Why |
|---|---|---|---|
| 1 | Recruitment, payroll and ratings have no data. What should their screens do? | Show "Not available yet" to HR, plus the real alternatives | Honest, and the design is ready for later |
| 2 | Where do forecasts run? | Inside the app first (option A) | No new hosting; enough for the data there is |
| 3 | Risk score per employee? | No | Unreliable with few exits, and a privacy and fairness risk |
| 4 | Whom does a manager see? | Everyone below them | The app does this for attendance and loss of pay |
| 5 | Permission names | Your list, for the two new modules only | The present list is not used, and changing the whole app is another project |
| 6 | *Employees > Reports* shows the whole company to managers. Change it? | Yes, as a separate small change | It does not match the rule for these modules |
| 7 | How many minutes after shift start is late? | 15, changeable per company | There is no rule today |
| 8 | Are people who left before the app was used in the system? | Add them, or set a history start date | Without it, attrition and growth are wrong |
| 9 | Chart library? | Recharts, after a short test with React 19 | Drawing 40 charts by hand costs more and is harder to make accessible |
| 10 | Which plans include the modules? | Decide before release | The code has a plan feature `analytics_advanced`, not used yet |
| 11 | Pie charts were asked for in four places. Use donuts? | Yes, with the numbers next to them | The app already uses a donut, and close values are easier to read with numbers |
| 12 | Where does the app run in production? | Tell us the host | It limits how long a background job may take |
