# What was built, and where it differs from the plan

The other documents are the plan. This page says what the app does now. When they disagree, this page is right.

## Done: HR Analytics

| Page | Address | Who |
|---|---|---|
| Overview, Workforce, Attendance, Leave, Performance | `/analytics`, `/analytics/<page>` | Super Admin, HR Admin, HR Manager: the company. Manager: everyone below them |
| Recruitment | `/analytics/recruitment` | Super Admin, HR Admin, HR Manager |
| Payroll | `/analytics/payroll` | Super Admin. Every visit is written to the audit log |
| My analytics | `/analytics/me` | Everybody with an employee record, only their own figures |
| Settings | `/analytics/settings` | Super Admin, HR Admin |

Recruitment, Payroll and Performance say what is missing (jobs and applications, pay runs, reviews) and show what the app does have: the pre-onboarding pipeline, days of loss of pay, and goals.

## Done: HR Forecasting

| Page | Address | Who |
|---|---|---|
| Overview | `/forecasting` | Super Admin, HR Admin, HR Manager: the company or a department. Manager: their team |
| Headcount, Attendance, Leave | `/forecasting/headcount`, `/attendance`, `/leave` | The same |
| People leaving | `/forecasting/attrition` | Super Admin, HR Admin, HR Manager. Never a manager |
| Scenarios | `/forecasting/scenarios` | Super Admin, HR Admin, HR Manager. Only the person who saved one, or a Super Admin, can delete it |
| Accuracy | `/forecasting/accuracy` | Super Admin, HR Admin, HR Manager |
| History | `/forecasting/history` | Everyone who sees forecasts, only for their own groups |

- "Run forecast" is for Super Admin and HR Admin, at most 10 times a day each. It is written to the audit log.
- **Recruitment and payroll cost are "Not available yet"**, because the app does not record vacancies or paid salaries.
- Employees have no forecasts at all.

### What a forecast needs

| Forecast | History | Group |
|---|---|---|
| Headcount | 12 full months, and "Records are complete since" in the Analytics settings | 10 people |
| People leaving | 24 full months with at least 30 people who left, and the same setting | Company, or a department of 25 |
| Attendance | 60 working days, at most one in ten without any check-in | 10 people |
| Leave | 26 weeks since the first approved leave | 10 people |

With less, the page says what is missing and shows no number. The start date must be set by HR: people who left before the app was used may be missing, and the forecast would then show growth that never happened. A forecast reaches at most half as far ahead as its history reaches back.

### How it is made

- `server/forecasting/make.ts` makes all forecasts of a company in one run. It reads the data once and adds it up for the company, each department and each manager's team. Pages only read what is stored (`server/forecasting/load.ts`).
- `/api/cron/forecasts` runs daily and makes the forecasts of each company once a week. Sandboxes are left out. It stops after 4 minutes and goes on the next day.
- "Run forecast" answers at once and works after the answer. One run per company at a time. A run that was stopped halfway is given up after 15 minutes.
- Tables: `forecast_runs`, `forecasts`, `forecast_scenarios`. They hold counts, never names. Runs are kept for two years.
- `lib/forecast/engine.ts` tries simple and time series methods, tests each on at least 6 earlier moments, and uses the best. There is no machine learning model and no Python service. The history of one company is too short for them.
- A department means the people who are in it today, also for the past, because the app does not keep earlier departments. The nightly counts will allow the real past later.

### Differences from the forecasting plan

| Plan | Now |
|---|---|
| Headcount is worked out from joiners and leavers | Headcount is forecast. Leavers come from the past, joiners are the rest, so the three still add up |
| "Low" when a method is no better than the simple one | "Fair" at best. "Low" is only for an error above 25% |
| The weekly level of people HR wants at work, in amber | Not built. There is no such setting yet |
| Attendance as an assumption in a scenario | Not built. A scenario changes headcount only |
| Length of service and reasons on the page for people leaving | A link to Analytics, Workforce, which has both |
| Own period for "how far ahead" | A list of fixed choices |
| Schedule on or off | Always weekly, when the job is called |

## How it works

- `server/analytics/scope.ts` decides whose data a request may use. Every figure, chart, list and file starts from it. A filter can only make it smaller.
- One page is one description of figures, charts and a table (`lib/analytics/view.ts`). The screen, "view as table" and the CSV file all come from it, so they always agree.
- Pages read the data on the server. There are no `GET /api/analytics/...` routes. The list of people behind a figure is a server action.
- `/api/cron/workforce-snapshot` stores yesterday's counts per department, location and type every night. No page uses them yet. In some months, forecasts of departments can.

## Differences from the plan

| Plan | Now |
|---|---|
| Several departments or locations at once | One of each |
| A filter for status | None. The chart "People by status" shows it |
| Small groups hidden everywhere | Hidden for attrition and retention (under 10 people) and gender (a group under 5) |
| "Waiting now" opens Leave | It opens the list of requests that wait |
| Snapshot rows unique per day and group | No unique index. A day is always replaced as a whole |
| Attendance counts every day of the period | It starts at the first check-in of the company. Before it nobody used attendance, so nobody was absent |

## Speed

Measured with 1,009 people and 126,000 days of attendance, on a laptop with very little free memory. Workforce and Leave: about half a second. Overview and Attendance: about one second to work out, but 2.5 to 9 seconds to open in the browser. Payroll: 5 to 10 seconds, because it runs the loss of pay calculation of Leave for six months. Measure again on the real server before deciding whether to keep results for a few minutes.
