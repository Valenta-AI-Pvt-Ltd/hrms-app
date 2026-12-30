# Component inventory

*Exists* means there is something in the app to reuse. *Extend* means a similar part exists. *New* means it must be made.

## 1. Rules for all components

- **Data:** a component gets data that is already limited to what the viewer may see. It never asks for more and hides it.
- **Permission:** decided on the server. A card without permission is not sent at all.
- **Loading, empty, error, too small, not available:** as in [chart-visualization-guidelines.md](chart-visualization-guidelines.md#5-loading-empty-and-error). The tables below only name what differs.
- **Responsive:** fills its column. The page decides the columns.
- **Keyboard:** everything clickable can be reached and used.

## 2. Page parts

| Component | State | Purpose | Main props | Behaviour | On phones |
|---|---|---|---|---|---|
| `DashboardHeader` | Extend | Icon, title, description, scope ("Whole company" or "Your team · 14 people"), last update, actions | title, scope, updatedAt, actions | — | Actions go below; Export moves into a menu |
| `DashboardSidebar` | Exists: `components/nav/sidebar.tsx` | The app's menu. Add *Forecasting*; for employees the item is *My analytics* | — | — | Slide-out menu |
| `AnalyticsTabs` | Extend | Overview, Workforce, Attendance, Leave, Recruitment, Payroll, Performance | items allowed for the viewer, active | Keeps the filters | Scrolls sideways |
| `GlobalFilterBar` | Extend: `FilterBar` | All filters in one row | options, values, onChange | Kept in the address; "Clear filters"; shows what is active | One "Filters (2)" button opens a sheet from the bottom |
| `DateRangePicker` | New | Ready-made periods and own dates | value, max length, onChange | Own dates checked before use; arrows to the earlier and later period | Full-width sheet |
| `ExportMenu` | Extend: `ExportButton` | CSV of the table or chart, print | items, link | Shows progress and "Too many downloads" | In the header menu |
| `EmptyState` | Extend | One icon, one sentence, one action | icon, text, action | — | Same |
| `NotAvailableYet` | Extend: `ComingSoon` | Says which data is missing and offers the alternative | what, needs, alternative | — | Same |

## 3. Figures and insights

| Component | State | Purpose | Main props | Behaviour | Own states |
|---|---|---|---|---|---|
| `KPICard` | Extend: `FigureStrip` | One figure with its change | label, value, unit, change, better ("up", "down" or neither), note, link | The whole card is the link | No earlier period: no change shown. Too small: "Hidden" |
| `ChangeBadge` | New | "▲ 4% vs previous 30 days" | value, better | Green or red **only** when up or down is clearly better. Headcount is neutral grey | No change: "Same as before" |
| `HRInsightCard` | New | One sentence with its numbers | level, text, figures, link | Link opens the chart with the right filter | None: "Nothing unusual in this period" |
| `AnalyticsDataTable` | New | Sortable table with totals | columns, rows, sort, page | Sort, pages of 25, row opens details | On phones the first column stays while the rest scrolls |

## 4. Charts

All get: `title`, `subtitle`, `series`, `format`, `onSelect?`, `note?`, `tableColumns`.

| Component | State | Used for | Data | Special |
|---|---|---|---|---|
| `ChartCard` | New | The frame around every chart: header, legend, menu, table view, states | — | One frame, so all states look the same |
| `TrendChart` | New | `WF-C3`, `AT-C1`, `AT-C5`, `LV-C2` | [{ date, value }] per series, up to 4 | Gaps for missing days |
| `AreaChart` | New | `AT-C8` | One series | Starts at 0 |
| `BarChart` | New | `WF-C4`, `WF-C5`, `AT-C2`, `AT-C3`, `LV-C3`, `LV-C6`, `LV-C7`, `PF-C6`, `PY-C7` | [{ name, values }] | Kinds: horizontal, grouped, stacked. "Show all" after 10 rows |
| `DonutChart` | Extend: *Reports* page | `WF-C1`, `WF-C2`, `WF-C7`, `WF-C8`, `AT-C6`, `LV-C1`, `LV-C4` | [{ name, value }], up to 6 + Other | Total in the middle, list beside it |
| `PieChart` | — | Not made. `DonutChart` is used instead; see [the reason](chart-visualization-guidelines.md#1-choosing-the-chart) | — | — |
| `Histogram` | New | `WF-C6`, `AT-C7` | [{ from, to, count }] | Steps are fixed, no gaps between bars |
| `Heatmap` | New | `AT-C4`, `LV-C5` | [{ x, y, value }] | Colour key with numbers; empty cell for no data |
| `StageBars` (`RecruitmentFunnel`) | New | `RC-C7` now; `RC-C1` and `RC-C5` later | [{ stage, count }] | Bars from the same left edge, with the share that moved on |
| `MiniTrend` | New | Small line inside a figure card, optional | [value] | No axis; the card gives the numbers |

## 5. Forecasting

| Component | State | Purpose | Main props | Behaviour | Own states |
|---|---|---|---|---|---|
| `ForecastChart` | New | Actual, forecast and range in one chart | actual, forecast, ranges, planned, startsAt, scenario? | Tooltip as a sentence | Low accuracy: amber line above |
| `ConfidenceIntervalChart` | — | Part of `ForecastChart`, not separate | — | Both ranges can be hidden one by one; at least one stays | — |
| `HorizonPicker` | New | 30 days, 90 days, 6 months, 12 months, own | value, max, reason | Choices beyond the limit are off, with the reason | — |
| `ForecastSummaryCard` | New | One forecast in short: value, range, accuracy, date | metric, value, low, high, accuracy, madeAt | Opens the forecast | Not enough data: a progress bar "7 of 12 months" |
| `AccuracyBadge` | New | Good, Fair, Low, with an icon | label, sentence | Explains itself on hover or tap | — |
| `ForecastExplanation` | New | The questions and answers of the specification | answers | First three open, the rest behind "More" | — |
| `ModelComparisonCard` | New | The methods that were tried, the best one first | [{ method, error, chosen }] | — | Only the baseline was possible: says why |
| `ModelMetricsTable` | New | MAE, RMSE, MAPE, WAPE per method | rows | Each name has a plain explanation | MAPE: "Not available for this series" |
| `RunForecastButton` | New | Starts a run | metric, state | Waiting, Running, Ready, Failed. Off while one is running | Limit reached |
| `ScenarioBuilder` | New | Type in assumptions and see the result | assumptions, limits | The result changes while typing; "Save", "Reset" | Pay assumption: not available |
| `ScenarioCompare` | New | Up to 3 scenarios next to the forecast | scenarios | — | Based on an older forecast: note |
| `ForecastHistoryTable` | New | All runs | rows, filters | A row opens that forecast as it was | — |
| `ActualVsForecast` | New | Real values against earlier forecasts | points | — | "The first comparison comes after January 2027" |

## 6. My analytics

| Component | State | Purpose |
|---|---|---|
| `MyAttendanceCard` | Extend: Attendance page | This month: days present, home, leave, hours |
| `MyLeaveCard` | Extend: Leave page | Days left per type |
| `MyUpcoming` | Extend: Home | Coming approved leave and holidays |

## 7. Permission per component

| Component | Needs |
|---|---|
| Cards and charts of a topic | `analytics.<topic>.view`, plus scope |
| `HRInsightCard` | The permission of the topic it speaks about |
| `ExportMenu` | `analytics.export` |
| `ForecastChart`, `ForecastSummaryCard`, `ForecastExplanation` | `forecasting.<topic>.view` |
| `ModelComparisonCard`, `ModelMetricsTable` | `forecasting.model_performance.view` |
| `RunForecastButton` | `forecasting.run` |
| `ScenarioBuilder`, `ScenarioCompare` | `forecasting.scenario.run` |
| `ForecastHistoryTable`, `ActualVsForecast` | `forecasting.history.view` |
| My analytics | `analytics.personal.view`, own data only |
