# Screens

18 screens: 7 analytics, 1 personal, 10 forecasting. Codes such as `WF-C3` point to [analytics-dashboard-specification.md](analytics-dashboard-specification.md).

## 1. Navigation

```text
Sidebar, group "Intelligence"
├─ Analytics            HR and managers      /{company}/analytics
│   Tabs: Overview · Workforce · Attendance · Leave · Recruitment · Payroll · Performance
├─ Forecasting          HR and managers      /{company}/forecasting
│   Tabs: Overview · Headcount · Attrition · Attendance · Leave · Recruitment · Payroll
│   "More" menu: Scenarios · Model performance · History
├─ My analytics         employees            /{company}/analytics/me
└─ Documents            exists today
```

- HR and managers reach *My analytics* from a link in the Analytics header.
- An employee who types the address of a company screen gets "Page not found".
- Tabs a person may not open are not shown.
- Filters stay when changing tabs in Analytics. Forecasting has its own filters.

## 2. Shared by all analytics screens

**Order from top to bottom:** header, tabs, filter bar, figure cards, charts, table.

**Header:** dark icon tile, "Intelligence", title, scope ("Whole company · 214 people" or "Your team · 14 people"), "Updated 10:42", and *Export*.

**States for the whole page**

| State | What it shows |
|---|---|
| Loading | Header and tabs at once; cards and charts as grey shapes |
| Manager without a team | "Nobody reports to you yet. HR sets this on each person's profile." |
| New company without data | "Analytics starts when people check in and ask for leave." with links to add people |
| One card fails | Only that card shows an error |

**Responsive:** phone: one column, cards two per row, filters in a sheet. Tablet: charts in one column, cards two per row. From 1024 px: charts in two columns. From 1280 px: cards four per row.

## 3. Analytics

### A1 Overview

- **Purpose:** see in a minute how the company or team is doing.
- **Who:** HR (company), managers (team).

```text
┌ Header ─────────────────────────────────── Export ┐
│ Tabs                                              │
│ Filters: [Last 30 days ▾] [Department ▾] [More ▾] │
├────────────┬────────────┬────────────┬────────────┤
│ Headcount  │ Attendance │ On leave   │ Attrition  │
│ WF-02      │ AT-06      │ today AT-03│ WF-09      │
├────────────┴────────────┼────────────┴────────────┤
│ Insights, up to 5       │ Headcount over time     │
│                         │ WF-C3                   │
├─────────────────────────┼─────────────────────────┤
│ Daily attendance AT-C1  │ People by dept. WF-C1   │
├─────────────────────────┼─────────────────────────┤
│ Leave by type LV-C1     │ Joiners, leavers WF-C4  │
├─────────────────────────┴─────────────────────────┤
│ Table: departments with headcount, attendance %,  │
│ leave days per person, leavers                    │
└───────────────────────────────────────────────────┘
```

- **Filters:** period, department, location; under *More*: employment type, manager.
- **Actions:** each card and chart opens its own screen with the same filters. A table row filters by that department.
- **Manager:** attrition is replaced by *Requests waiting* (`LV-03`) when the team has fewer than 10 people. The table lists only the departments of their people.
- **Phone:** insights come right after the cards. The table shows department and two columns; tap for the rest.

### A2 Workforce

- **Purpose:** size, make-up and movement of the workforce.
- **Cards, row 1:** Headcount `WF-02`, New joiners `WF-04`, Left `WF-06`, On notice `WF-05`. **Row 2:** Growth `WF-07`, Retention `WF-08`, Attrition `WF-09`, Average tenure `WF-10`. A text line under the cards: "241 records in total: 214 active, 27 inactive" (`WF-01`, `WF-03`).
- **Charts:** `WF-C3` wide with `WF-C1`; `WF-C4` with `WF-C5`; `WF-C6` with `WF-C7`; `WF-C2` in a normal column; HR only: `WF-C8` with reasons for leaving `EX-01`; bench `EX-03` when used.
- **Table:** departments with headcount, joiners, leavers, attrition, change.
- **Filters:** all, including status.
- **Actions:** click a month in `WF-C3` or `WF-C4` for a side panel with who joined and left.
- **Notes on the screen:** "Uses each person's current department." and, when set, "Exits are counted from 1 Dec 2026."
- **Manager:** without On notice, `WF-C8`, `EX-01` and `EX-03`.

### A3 Attendance

- **Purpose:** who is at work, and how it changes.
- **Row "Today":** Present `AT-01`, Not checked in `AT-02`, On leave `AT-03`, Working from home `EX-02`. These do not follow the period.
- **Row "In this period":** Attendance % `AT-06`, Average hours `AT-07`, Late arrivals `AT-04`, Early check-outs `AT-05`. Smaller: Extra hours `AT-08`, Average daily attendance `AT-10`.
- **Charts:** `AT-C1` wide; `AT-C2` with `AT-C3`; `AT-C4` wide; `AT-C5` with `AT-C6`; `AT-C7` with `AT-C8`.
- **Table:** departments with attendance %, absences per 100 expected days, late arrivals, average hours.
- **Actions:** click a day in `AT-C1` for the people absent that day. *Not checked in* opens the list; HR and the manager can go to the person's attendance page.
- **States:** on a weekend or holiday the *Today* row says "Today is a day off: Republic Day". People who never check in: "12 people do not use check-in and are not counted."
- **Regularisation requests** `AT-09`: no card, because the app has no such requests.

### A4 Leave

- **Purpose:** how much leave is used, by whom in groups, and what is waiting.
- **Cards, row 1:** Requests `LV-01`, Approved `LV-02`, Waiting now `LV-03` (amber when old), Rejected `LV-04`. **Row 2:** Days taken `LV-05`, Days per person `LV-06`, Used this year `LV-07`, Average days left `LV-08`.
- **Charts:** `LV-C2` wide with `LV-C1`; `LV-C3` with `LV-C4`; `LV-C5` wide; `LV-C7` with `LV-C6`.
- **Below:** loss of pay days per month `PY-C7`, with a link to *Leave > Loss of pay*.
- **Table:** departments with requests, days, days per person, share approved.
- **Extra filter:** leave type. Managers do not see sick leave as its own type.
- **Actions:** *Waiting now* opens *Leave > Your team*.

### A5 Recruitment

- **Who:** HR only.
- **Today:** two areas.
  1. A `NotAvailableYet` box: "Recruitment analytics needs jobs, candidates and applications. This HRMS does not record them yet." No empty charts and no sample numbers.
  2. **Pre-onboarding pipeline**, real data: `RC-C7`, cards for *In progress*, *Waiting for HR*, *Joining in the next 30 days*, and a table by joining date with a link to *Onboarding*.
- **Later design (draw it now, marked "when data exists"):** cards `RC-01` to `RC-09`; `RC-C1` wide; `RC-C2` with `RC-C3`; `RC-C4` with `RC-C5`; `RC-C6` wide.

### A6 Payroll

- **Who:** Super Admin, and people given the payroll permission.
- **Today:** a `NotAvailableYet` box ("Payroll analytics needs pay runs. This HRMS does not have them yet.") and **Loss of pay days** `PY-C7` with a table per department.
- **Later design:** a lock icon and "Only people with payroll access see this page". Cards `PY-01` to `PY-08`; `PY-C1` wide; `PY-C2` with `PY-C4`; `PY-C3` with `PY-C5`; `PY-C6`. No list of people, and no group of fewer than 5.

### A7 Performance

- **Today:** a `NotAvailableYet` box for ratings, and **goals**: cards Completed `PF-06`, Past due `PF-07`, People with a goal `PF-08`; chart `PF-C6`; table per department.
- **Later design:** cards `PF-01` to `PF-05`; `PF-C1` with `PF-C3`; `PF-C2` with `PF-C4`; `PF-C5` wide.
- **Note on the screen:** "Goals are set by each person. This is not a rating."

### P1 My analytics

- **Purpose:** a person's own figures, phone first.
- **Who:** everyone with an employee record. Only their own data.

```text
┌ My analytics ────────────── [This month ▾] ┐
│ Present 18 · Home 4 · Leave 2 · Avg 8.2 h  │
├────────────────────────────────────────────┤
│ My month: small calendar with a mark per   │
│ day (present, home, leave, holiday, absent)│
├────────────────────────────────────────────┤
│ My leave: one bar per type                 │
│   Annual ███████░░ 11 of 18 left           │
├────────────────────────────────────────────┤
│ My leave over the last 12 months           │
├────────────────────────────────────────────┤
│ Coming up: approved leave, next holidays   │
├────────────────────────────────────────────┤
│ My goals: progress                         │
└────────────────────────────────────────────┘
```

- **Filter:** period only. **No** comparison with colleagues or with the company average.
- Links to the Attendance, Leave and Performance pages. No export.
- **Without an employee record:** "Your account has no employee record, so there is nothing to show."

## 4. Shared by all forecasting screens

**Header:** icon, "Forecasting", what is forecast, scope, "Forecast made 2 Jan 2027", *Run forecast* (Super Admin and HR Admin).

**Line under the header, always visible:** "Forecasts are estimates based on past data. Do not use them alone to decide about people."

**Controls:** how far ahead (30 days, 90 days, 6 months, 12 months, own), department.

**Layout of F2 to F5**

```text
┌ Header ───────────────────────────── Run forecast ┐
│ Tabs · Controls                                   │
├───────────────────────────────────────────────────┤
│ In short: "About 219 people by 31 March, likely   │
│ between 212 and 226."        [Accuracy: Good ✓]   │
├───────────────────────────────────────────────────┤
│ ForecastChart, full width                         │
├─────────────────────────┬─────────────────────────┤
│ Why this forecast       │ How good is it          │
│ (explanation)           │ (chosen method, error)  │
├─────────────────────────┴─────────────────────────┤
│ Table: month, forecast, likely from, likely to    │
└───────────────────────────────────────────────────┘
```

**Phone:** the sentence, the chart (scrolls sideways when long), then explanation, accuracy and table as sections that open.

**States:** all seven of [forecasting-dashboard-specification.md](forecasting-dashboard-specification.md#11-states-every-forecast-screen-needs) must be drawn. "Not enough data" is the one most customers see first, so it needs as much care as the chart.

## 5. Forecasting

### F1 Forecast overview

- **Purpose:** all forecasts at a glance.
- One `ForecastSummaryCard` each for headcount, attrition, attendance and leave demand, plus recruitment and payroll as "Not available yet" for those who would see them.
- Each card: value, likely range, accuracy, date, small chart. Or the progress to enough data.
- Below: the large chart of the chosen card (headcount first), the last 5 runs, and a link to *Scenarios*.
- **Manager:** headcount, attendance and leave of the team, when the team is large enough.

### F2 Headcount

- Chart: actual and expected headcount. A second small chart: expected joiners and leavers as grouped bars, with the range as thin lines.
- "Already planned": 4 people joining, 2 with a last working day.
- Department table: now, expected, change. Departments under 10 people show "Too small for a forecast".
- Action: *Try a scenario* opens F8 with this forecast.

### F3 Attrition

- **Who:** HR only.
- Card: expected leavers in the period, with a range. Chart: leavers per month, actual and expected, and the yearly rate as text (no second axis).
- By length of service: past leavers in groups (under 1 year, 1–2, 2–5, 5+). Past data, not a forecast.
- Reasons for leaving, past data.
- **Never:** names, a list of people "at risk", or scores.
- Text: "This is about groups. It does not say who will leave."

### F4 Attendance

- Chart: expected attendance % per week, with holidays marked.
- "People expected at work" per day for the next 14 days, using approved leave that is already known. A day is amber when fewer people are expected than the level HR set.
- Department filter for departments of 10 or more.

### F5 Leave

- Chart: expected leave days per week or month, with approved leave as a filled part and the expected rest above it.
- Heatmap of the coming 8 weeks: share of people on approved leave per day.
- Text when the yearly season is not known yet.

### F6 Recruitment

- `NotAvailableYet`: "This needs past vacancies and hires." Shows what is known: people joining, from pre-onboarding, and expected leavers from F3.
- **Later design:** expected vacancies per department, time to fill.

### F7 Payroll

- **Who:** Super Admin, and people given the payroll permission. `NotAvailableYet` today.
- **Later design:** expected total cost with a range, by department; PF and overtime as separate lines.

### F8 Scenarios

- **Purpose:** try assumptions. Not a prediction, and it must not look like one.

```text
┌ Scenarios ───────────────── [Save] [Compare] ┐
│ Amber line: "You are changing assumptions.   │
│ This is not a forecast."                     │
├──────────────────┬───────────────────────────┤
│ Assumptions      │ Chart: actual, forecast,  │
│ Hire [20] people │ your scenario             │
│ in [Apr ▾]       │                           │
│ Attrition [+0%]  │ Forecast 220              │
│ Attendance [0]   │ Your scenario 238 (+18)   │
│ Department ▾     │                           │
│ Pay: not available                           │
├──────────────────┴───────────────────────────┤
│ Saved scenarios, compare up to 3             │
└──────────────────────────────────────────────┘
```

- Each field has a slider and a number box, with its limits shown. *Reset* goes back to the forecast.
- **Phone:** assumptions first, a small result bar that stays at the bottom, then the chart.

### F9 Model performance

- **Who:** Super Admin and HR Admin; HR Manager can only look.
- For each forecast: chosen method, version, data period, last training, accuracy, state.
- `ModelComparisonCard` and `ModelMetricsTable`. Each measure has a plain explanation.
- Warning when recent forecasts were worse than tested.
- Super Admin: schedule on or off, "Train again".

### F10 Forecast history

- Table: date, what, scope, how far ahead, method, accuracy, started by, state. Filters for what and state.
- A row opens that forecast as it was, with the real values that came later.
- `ActualVsForecast`: "In 7 of 9 months, the real value was inside the likely range."

## 6. Moving around

```text
A1 card or chart ──> its screen, same filters ──> side panel ──> person's page (if allowed)
A2 headcount ──────> F2 "See the forecast"
A3 attendance ─────> F4        A4 leave ──> F5
F1 card ───────────> F2–F7 ──> F8 scenario ──> saved scenario
F2–F7 "How good is it" ──> F9        Header date ──> F10
```

The browser's back button always returns to the same filters and position.
