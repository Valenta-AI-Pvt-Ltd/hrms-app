# HR Forecasting: specification

What is forecast, with which method, how it is tested, and what the screen must say about it.

## 1. Rules

1. **A forecast is an estimate.** Every forecast shows a range and how accurate it has been. The words "will" and "guaranteed" are not used; "is expected to" and "likely" are.
2. **No forecast without enough data.** The screen then says what is missing and when it may be ready. It never fills the gap with made-up numbers.
3. **Simple wins ties.** A method is used only if it beats the simple baseline on this company's own past data.
4. **Same access as Analytics.** A manager's forecast covers only their team. A forecast never shows more than the person may see in Analytics.
5. **Nothing is decided about a person.** Forecasts are about groups.
6. **Training never happens while a page loads.**

## 2. What is forecast

| ID | Forecast | Based on | Step | Possible today? |
|---|---|---|---|---|
| FC-01 | Headcount, joiners and leavers | Join and exit dates | Month | Maybe. Needs correct past exits |
| FC-02 | Attrition of the company or a large department | Exit dates | Month | Maybe. Needs correct past exits |
| FC-03 | Attendance and absence | Attendance, leave, holidays | Day, shown per week | When about 3 months are recorded |
| FC-04 | Leave demand | Approved leave, holidays | Week or month | Weekly after 6 months, monthly after 2 years |
| FC-05 | Recruitment | Job and application data | Month | **No.** There is no recruitment data |
| FC-06 | Payroll | Pay data | Month | **No.** There is no pay data |

**Known in advance, so not forecast:** approved leave in the coming weeks, holidays, joining dates of candidates in pre-onboarding, and last working days already set. Forecasts use these as facts, and the chart marks them as "already planned".

## 3. How much history each forecast needs

| Forecast | Least | Better | If there is less |
|---|---|---|---|
| Headcount | 12 months of month ends | 24 months or more | "Not enough history yet" |
| Yearly season in joiners, leavers or leave | 24 months | 36 months | Forecast without a yearly pattern, and say so |
| Attrition | 24 months and 30 exits | 36 months | "Not enough exits to forecast" |
| Attendance | 60 working days | 120 working days | "Not enough history yet" |
| Weekly leave | 26 weeks | 52 weeks | "Not enough history yet" |
| Monthly leave | 24 months | 36 months | Use the weekly forecast |
| Any forecast for one department | 10 people on average, plus the rows above | 25 people | Offer the company forecast instead |

- **How far ahead:** at most half the length of the history, and never more than 12 months. Longer choices are shown but switched off, with the reason.
- **Past exits are the main risk.** People who left before the company started using the app are usually not in it. The history of `FC-01` and `FC-02` therefore starts at the later of the first recorded exit and a **start date that HR confirms**. Before the first forecast, HR is asked: "Are all people who left since [date] in the system?"

## 4. Methods

### Which are used

| Method | Used for | Decision |
|---|---|---|
| Last value, or same period last year | All, as the baseline to beat | Always |
| Moving average | Short or noisy series | Yes |
| Exponential smoothing: simple, and with a trend that flattens | Headcount, attrition, leave | Yes |
| Holt-Winters (with a season) | Attendance per weekday; monthly leave after 24 months | Yes |
| Linear regression with calendar facts (weekday, month, holiday next to a weekend, planned leave) | Attendance, leave | Yes |
| ARIMA and SARIMA | Monthly series after 36 months | Later. Needs a Python service |
| Random Forest, gradient boosting, XGBoost | Daily attendance and leave after 2 years, with many departments | Later, only if it beats the methods above |
| Prophet | Daily series with several seasons | Later. An alternative to Holt-Winters |
| LSTM | — | No. It needs thousands of points; a company has 12 new monthly points a year |

**Why so few at the start:** two years of monthly data is 24 points. With that little, complex methods mostly learn noise. The first group needs no new service and can run in the app's own language. The design is the same either way, so more methods can be added later without new screens.

### Joining the parts

Headcount is not forecast on its own. It is worked out, so the numbers always add up:

`headcount next month = headcount now + expected joiners − expected leavers`

Company totals and department forecasts are made separately and may differ slightly. The screen shows the company forecast as the main one.

## 5. Training and testing

1. Collect the series for the scope from the daily snapshot (or from dates, before snapshots exist).
2. Check it: enough points, no missing stretches, no impossible values. Problems stop the run with a clear reason.
3. Leave out the current, unfinished month or week.
4. Fill single missing points from their neighbours and count them. More than 10% missing stops the run.
5. Add calendar facts: weekday, month, holidays, planned leave.
6. Look for a trend and a season. A season counts only if it appears in at least two full cycles.
7. **Test by going back in time** (rolling origin): train on the first part, predict the next step, move forward, repeat. At least 6 rounds. Data is never shuffled.
8. Compare every method with the baseline on the same rounds.
9. Pick the method with the lowest error. If none beats the baseline by 5% or more, use the baseline and say so.
10. Train the chosen method on all data and make the forecast with its range.
11. Store the forecast, the method and the test results. Older ones stay.

### Measures

| Measure | Meaning | On the screen |
|---|---|---|
| MAE | Average size of the error, in people or days | "Usually off by about 3 people" |
| RMSE | Like MAE, but large errors count more | Details only |
| WAPE | Total error ÷ total actual | "Usually off by about 6%". The main percentage |
| MAPE | Average percentage error | Details only. **Cannot be worked out when an actual value is 0**, such as a month without leavers; then "Not available for this series" |

If all actual values are 0, WAPE does not exist either, and only MAE is shown. MAPE must never be made to work by skipping the zeros in silence or adding a small number.

### Accuracy in words

| Label | Rule |
|---|---|
| Good | WAPE under 10%, and better than the baseline |
| Fair | WAPE from 10% to 25% |
| Low | WAPE over 25%, or no better than the baseline. The forecast is shown with a warning |

For attrition, where the numbers are small, the label uses MAE: Good is up to 1 person a month, Fair up to 2.

### The range

- Two bands: 80% (darker) and 95% (lighter). They come from the errors in the test rounds, not from a formula that assumes perfect data.
- The band gets wider further ahead.
- Counts never go below 0, and percentages stay between 0 and 100.
- In words: "In 8 of 10 cases, we expect between 212 and 226 people."

## 6. Attrition and individual people

**We recommend not building a risk score for each employee, and it is not in the first version.** Reasons:

- With tens of exits, a model for individuals would be wrong very often.
- A score can turn into a decision about someone's job, and can carry hidden bias.
- Whoever sees the score can treat that person differently, even when it is wrong.

What we offer instead: attrition for the company and for departments with 25 or more people, by length of service, and the reasons people gave when they left.

**If it is wanted later**, all of this comes first: written approval from the company's legal and privacy owners; at least 200 past exits; no use of gender, age, marital status, health, leave reason or other protected or medical details; only Super Admin sees it, and opening it is logged; no automatic action; an explanation for each score; a yearly bias check; and a way for a person to object.

## 7. Scenarios ("what if")

A scenario is arithmetic on assumptions that a person types in. It is **not** a prediction, and it must look different: a dashed amber line named "Your scenario" next to the blue forecast.

| Assumption | Allowed values | Changes |
|---|---|---|
| Extra people hired | 0 to 500, spread over chosen months | Headcount |
| Attrition compared with the forecast | −50% to +200% | Leavers, headcount |
| Attendance compared with the forecast | −30 to +10 points | People expected at work |
| A department grows or shrinks | −50% to +200% | Headcount of that department |
| Payroll cost | −50% to +100% | **Not available:** no pay data |

- Results sit next to the forecast: "Forecast 220 · Your scenario 238 · Difference +18".
- Up to 3 scenarios can be compared, and saved with a name. A saved scenario keeps the forecast it was based on. When a newer one exists, it says so.
- "What if we hire 20 people" can run without any forecast model. The base is then today's headcount, and the screen says that.

## 8. Explanation shown with each forecast

| Question | Example |
|---|---|
| How was this made? | "Smoothing with a trend that flattens" |
| Why this method? | "It had the smallest error of the 5 we tried on your data." |
| What did it see? | "Headcount grew by about 2 a month over the last 18 months." |
| Is there a season? | "No yearly pattern found. We need at least 2 years to look for one." |
| How sure is it? | "In 8 of 10 cases, between 212 and 226." |
| How good was it before? | "In 9 tests on past months, it was off by 3 people on average." |
| What can go wrong? | "It does not know about plans that are not in the system, such as a new office." |

These sentences are filled from stored results by fixed rules, not written by AI.

## 9. Running and keeping forecasts

- **By schedule:** once a week for attendance and leave, and once a month (on the 2nd) for headcount and attrition.
- **By hand:** "Run forecast" stores a request. A background job picks it up, and the page shows *Waiting*, *Running*, *Ready* or *Failed*. The same forecast cannot be started twice at once, and a person can start at most 10 a day.
- **History:** every run is kept for 24 months, with who or what started it, the method, the data period and the results.
- **Versions:** each stored result has a method version, so an old forecast can always be explained.

### Forecast against what happened

When a forecast month has passed, the real value is added next to it. A warning is shown, and the forecast is made again, when:

- the real value was outside the 95% band 2 times in a row, or
- the recent error is 1.5 times the tested error or more.

If the label becomes *Low* after that, the forecast stays visible with its warning.

## 10. How it could be built

| | A. Inside the app | B. A separate Python service |
|---|---|---|
| Methods | Baseline, smoothing, Holt-Winters, regression | Also ARIMA, Prophet, XGBoost |
| New parts to host | None: uses the scheduled jobs that exist | A service, a queue, its own security and deployment |
| Personal data leaves the app's server? | No | Only counts per day or month need to be sent |
| Fits today's data? | Yes | More than the data can use |

**We recommend A first.** Move to B when there are two or more years of clean daily data and the stored test results show that A is not good enough. The stored results are the same for both, so the screens do not change.

**Before either: start the daily snapshot as soon as possible.** Each day without it is history that cannot be recovered. It stores, per company and day, the number of people by department, location, employment type and status, and the present, absent and on-leave counts. No names.

## 11. States every forecast screen needs

| State | Says |
|---|---|
| Not enough data | What is missing, how much there is, and when it may be ready: "You have 7 of 12 months. Ready around June 2027." |
| Not available | "Payroll forecasting needs pay data, which this HRMS does not have yet." |
| Never run | "No forecast yet", with a button for those who may run it |
| Waiting or running | The previous forecast stays visible with its date |
| Failed | A plain reason and "Try again". Technical details go to the server log only |
| Old | "Made 45 days ago. Newer data is available." |
| Low accuracy | A warning above the chart, not hidden in the details |
