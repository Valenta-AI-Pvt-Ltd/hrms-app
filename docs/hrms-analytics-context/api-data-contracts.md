# API and data contracts (proposal)

**Nothing here exists yet.** It is the agreement for Stage 2, and it tells the designer which data each screen can count on.

## 1. How this fits the app

The app's pages call functions in `server/` directly, without a JSON API. The same functions should serve these pages. The addresses below are needed for changes after the page has loaded (filters, tables, status of a run) and for exports. Page and address must call **the same function**, so both have the same checks.

- Address: `/api/analytics/...` and `/api/forecasting/...`, with `orgSlug` in the query, as the exports do.
- `GET` reads. `POST` starts or saves something.
- Signed-in session only. The company, role and scope come from the session.
- Answers have `Cache-Control: private, no-store`.

## 2. Shared shapes

### Filters, as query parameters

| Name | Type | Rule |
|---|---|---|
| `orgSlug` | text | Required. Must be the person's own company |
| `from`, `to` | `YYYY-MM-DD` | Both or none. Not longer than 36 months; daily charts 12 months |
| `departmentId`, `locationId`, `managerId` | id, can be repeated | At most 50. Ids outside the scope are ignored |
| `type` | `FULL_TIME`, `PART_TIME`, `CONTRACT`, `INTERN`, `CONSULTANT` | Can be repeated |
| `status` | an `EmployeeStatus` | Workforce only |

### Answer

```ts
type Answer<T> = {
  data: T
  meta: {
    scope: "company" | "team" | "own"
    people: number            // how many people are counted
    from: string; to: string  // the period really used
    updatedAt: string         // ISO time
    notes: string[]           // sentences to show, such as "Uses each person's current department."
  }
}

type Figure = {
  id: string                  // "WF-02"
  value: number | null        // null: see why
  unit: "people" | "percent" | "days" | "hours" | "years" | "requests"
  previous: number | null     // null: no earlier period
  why?: "too_small" | "no_data" | "not_available"
}

type Series = { key: string; name: string; points: { x: string; value: number | null }[] } // null is a gap
type Slice = { key: string; name: string; value: number; hidden?: boolean }
type Cell = { x: string; y: string; value: number | null }
type Page<T> = { rows: T[]; page: number; pageSize: number; total: number }
```

Percentages are sent as 88.4, not 0.884, and rounded only on the screen.

### Errors

```ts
type Problem = { error: { code: string; message: string } } // message can be shown to the person
```

| Status | Code | When |
|---|---|---|
| 400 | `bad_request` | A filter is not valid |
| 401 | `signed_out` | No session |
| 404 | `not_found` | Not allowed, another company, or does not exist. Deliberately the same, as in the rest of the app |
| 409 | `already_running` | This forecast is running already |
| 422 | `not_enough_data` | With `{ have, need, unit, readyAround }` |
| 429 | `too_many` | Limit reached |
| 500 | `failed` | Anything else. Details only in the server log |

### Pages

`page` starts at 1; `pageSize` is 25 by default and at most 100. `sort=name` or `sort=-value`.

## 3. Analytics

| Method and address | Returns | Permission |
|---|---|---|
| `GET /api/analytics/overview` | `{ figures: Figure[]; insights: Insight[]; charts: { headcount: Series; attendance: Series; departments: Slice[]; leaveTypes: Slice[]; movement: Series[] }; table: DepartmentRow[] }` | `analytics.view`; each part also needs its own |
| `GET /api/analytics/workforce` | `{ figures; headcount: Series; movement: Series[]; departments, locations, types, statuses: Slice[]; tenure: Slice[]; gender?: Slice[]; reasons?: Slice[]; table }` | `analytics.workforce.view` |
| `GET /api/analytics/attendance` | `{ today: Figure[]; figures; daily: Series[]; departments: Slice[]; weekdays: Cell[]; late: Series; mix: Slice[]; hours: Slice[]; extra: Series; notTracked: number; table }` | `analytics.attendance.view` |
| `GET /api/analytics/leave` | `{ figures; monthly: Series; types: Slice[]; departments: Slice[]; answers: Slice[]; weekdays: Cell[]; left: Slice[]; used: Series[]; lossOfPay: Series; table }` | `analytics.leave.view` |
| `GET /api/analytics/recruitment` | `{ available: false; needs: string[]; pipeline: Slice[]; joining: Page<…> }` | `analytics.recruitment.view` |
| `GET /api/analytics/payroll` | `{ available: false; needs: string[]; lossOfPay: Series; table }` | `analytics.payroll.view` |
| `GET /api/analytics/performance` | `{ ratingsAvailable: false; needs: string[]; figures; goals: Series[]; table }` | `analytics.performance.view` |
| `GET /api/analytics/me` | `{ figures; days: { date, state }[]; leave: { type, left, given }[]; monthly: Series; upcoming; goals }` | `analytics.personal.view`. **Has no person parameter at all** |
| `GET /api/analytics/people` | `Page<{ employeeId, name, department, detail }>` | The permission of `metric` |
| `GET /api/export/analytics` | A CSV file | `analytics.export` and the permission of `view` |

`gender` and `reasons` are left out of the answer, not empty, for people who may not see them.

**`people`** is the list behind a mark. Parameters: `metric` (such as `AT-02`), `on` (a date) or the period, and the shared filters. It works for `WF-02`, `WF-04`, `WF-06`, `AT-02`, `AT-03`, `AT-04`, `AT-05` and `LV-08`; anything else gives 400.

```ts
type Insight = { id: string; level: "warning" | "info"; topic: string; text: string; figures: { name: string; value: number }[]; link: string }
type DepartmentRow = { departmentId: string | null; name: string; headcount: number; attendance: number | null; leaveDays: number | null; joined: number; left: number }
```

### Example

`GET /api/analytics/attendance?orgSlug=demo&from=2026-12-01&to=2026-12-30`, asked by a manager. The numbers only show the format.

```json
{
  "data": {
    "today": [{ "id": "AT-01", "value": 11, "unit": "people", "previous": null }],
    "figures": [{ "id": "AT-06", "value": 91.3, "unit": "percent", "previous": 93.0 }],
    "daily": [{ "key": "present", "name": "Attendance", "points": [{ "x": "2026-12-01", "value": 92.9 }, { "x": "2026-12-02", "value": null }] }],
    "notTracked": 1
  },
  "meta": { "scope": "team", "people": 14, "from": "2026-12-01", "to": "2026-12-30", "updatedAt": "2026-12-30T05:12:00Z", "notes": ["1 person does not use check-in and is not counted."] }
}
```

## 4. Forecasting

| Method and address | Returns | Permission |
|---|---|---|
| `GET /api/forecasting/overview` | `ForecastCard[]` | `forecasting.view` |
| `GET /api/forecasting/{metric}` with `horizon`, `departmentId?` | `Forecast` | The permission of the metric |
| `POST /api/forecasting/runs` `{ metric, departmentId?, horizon }` | 202 `{ runId, status }` | `forecasting.run` |
| `GET /api/forecasting/runs/{id}` | `{ status, startedAt, finishedAt, message }` | `forecasting.view` and the scope of the run |
| `GET /api/forecasting/history` with `metric?`, `status?`, `page` | `Page<Run>` | `forecasting.history.view` |
| `GET /api/forecasting/models` | `ModelInfo[]` | `forecasting.model_performance.view` |
| `POST /api/forecasting/scenarios/preview` `{ metric, forecastId?, assumptions }` | `{ points, difference }`. Nothing is saved | `forecasting.scenario.run` |
| `GET`, `POST /api/forecasting/scenarios` | Saved scenarios of the company | `forecasting.scenario.run` |
| `DELETE /api/forecasting/scenarios/{id}` | 204. Own ones; a Super Admin any | `forecasting.scenario.run` |
| `PUT /api/forecasting/settings` | Schedule, history start date | `forecasting.configure` |

`metric`: `headcount`, `attrition`, `attendance`, `leave`, `recruitment`, `payroll`. The last two answer `{ available: false, needs }`.

```ts
type Forecast = {
  id: string; metric: string; madeAt: string; unit: string
  actual: { x: string; value: number | null }[]
  forecast: { x: string; value: number; low80: number; high80: number; low95: number; high95: number }[]
  planned: { x: string; value: number; label: string }[]
  startsAt: string
  accuracy: { label: "good" | "fair" | "low"; mae: number; rmse: number; wape: number | null; mape: number | null; rounds: number; betterThanBaseline: boolean }
  method: { name: string; version: string; dataFrom: string; dataTo: string; points: number; season: string | null }
  explanation: { question: string; answer: string }[]
  maxHorizon: { days: number; reason: string }
}
type Run = { id: string; metric: string; scope: string; horizon: string; status: "waiting" | "running" | "ready" | "failed"; method: string | null; accuracy: string | null; startedBy: string; at: string }
type Assumptions = { hires?: { month: string; people: number }[]; attritionPct?: number; attendancePoints?: number; department?: { id: string; changePct: number } }
```

Limits for assumptions are those in [forecasting-dashboard-specification.md](forecasting-dashboard-specification.md#7-scenarios-what-if). The server checks them.

## 5. Scheduled jobs

Same protection as the jobs that exist (`Authorization: Bearer <CRON_SECRET>`).

| Address | When | Does |
|---|---|---|
| `GET /api/cron/workforce-snapshot` | Every night, after midnight in each company's time zone | Stores yesterday's counts. Can be run again safely |
| `GET /api/cron/forecasts` | Every 5 to 10 minutes | Runs waiting requests and those that are due. One at a time, with a time limit, and continues next time |

After the Sandbox is merged, both must leave out companies where `sandboxOfId` is set.

## 6. New tables

Only these. Names and types are settled in Stage 2.

| Table | Holds | Why it is needed |
|---|---|---|
| `workforce_snapshots` | Company, day, group (department, location, type), headcount, joiners, leavers, expected, present, absent, on leave. **No people** | Fast charts, and history that nothing else keeps |
| `forecast_runs` | Metric, scope, horizon, status, method, version, data period, test results, who started it | History, queue and explanation |
| `forecast_points` | Run, date, value, ranges | The forecast itself |
| `forecast_scenarios` | Name, base run, assumptions, who made it | Saved scenarios |

- A team's forecast is stored with the manager it belongs to, and is made again when the team changes.
- The late minutes and the history start date fit in the company settings that exist (`Organization.settings`); no new column is needed.
- No change to existing tables.

## 7. Speed and limits

- Past days come from `workforce_snapshots`; only today is counted live.
- Filters by manager, or by several groups together, cannot use the stored totals and are counted in the database for at most 12 months.
- One query per chart at most, never one per person.
- 60 analytics requests a minute and 10 manual forecast runs a day for each person.
