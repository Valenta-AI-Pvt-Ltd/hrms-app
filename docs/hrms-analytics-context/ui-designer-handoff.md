# Designer handoff: HR Analytics and Forecasting

This is the full briefing. You do not need to see the code. The other documents hold more detail if you want to look something up, but you can design everything from this one.

## 1. The product in short

The product is an HR system for companies, used in a browser on computers and phones. Each company sees only its own data. It already covers employees, attendance, leave, timesheets, onboarding, travel, a help desk and more.

You are designing two new modules inside it:

| | HR Analytics | HR Forecasting |
|---|---|---|
| Question | What is happening, and what happened? | What is likely to happen next? |
| Shows | Facts from the system | Estimates, always with a range |
| Feeling | Calm, clear, quick | Careful and honest about doubt |
| Main visual | Figure cards and several small charts | One large chart per page |
| Used | Daily or weekly | Monthly, before planning |
| Never | Decorative charts | A single number without its range |

**They must look related, but nobody may mistake a forecast for a fact.** That is the most important design task here.

## 2. What you must know first

1. **Some data does not exist yet.** The system has no recruitment, payroll or performance rating data. For these, design two things: the page as it is **today** ("Not available yet" plus a real alternative), and the page for **later**.
2. **Many companies will not have enough history** for forecasts at first. "Not enough data yet" is the first thing most people see in Forecasting. Design it as a real screen with progress, not as an error.
3. **The app has its own look.** Extend it; do not start a new style. Section 11 has the values. Only light mode exists.
4. **People see different amounts.** The same screen must work for HR with 1,000 people and for a team lead with 6.
5. **Use made-up names and numbers in your designs, and mark them as sample data.** Never real people.

## 3. Who uses it

| Person | What they see | What they need |
|---|---|---|
| **Super Admin**, head of HR or owner | The whole company, all pages, all settings | The big picture before a meeting |
| **HR Admin**, HR lead | The whole company. Pay only if given access. Can start forecasts | The monthly report, and finding problems |
| **HR Manager**, HR executive | The whole company. Pay only if given access. Can look at forecasts and try scenarios | The daily situation and waiting requests |
| **Manager**, team lead | Only the people below them. No recruitment, pay, gender, resignations or reasons for leaving | "Is my team complete?" in one minute |
| **Employee** | Only a page about themselves | Leave left and own attendance, mostly on a phone |

The header always says whose data it is: "Whole company · 214 people" or "Your team · 14 people".

A page someone may not open is not in their menu. Do not design "no access" messages; the app shows "Page not found".

## 4. Screens to design

| Code | Screen | Priority |
|---|---|---|
| A1 | Analytics overview | 1 |
| A2 | Workforce | 1 |
| A3 | Attendance | 1 |
| A4 | Leave | 1 |
| P1 | My analytics (phone first) | 1 |
| F1 | Forecast overview | 1 |
| F2 | Headcount forecast, the pattern for F3 to F5 | 1 |
| F3, F4, F5 | Attrition, Attendance and Leave forecast | 2 |
| F8 | Scenarios | 2 |
| F9, F10 | Model performance, Forecast history | 2 |
| A5, A6, A7 | Recruitment, Payroll, Performance: today | 2 |
| F6, F7 | Recruitment and Payroll forecast: today | 3 |
| A5, A6, A7, F6, F7 | The same pages for later | 3 |

## 5. Where it lives

The app has a dark sidebar on the left with groups. In the group **Intelligence**:

- **Analytics**, with underlined tabs: Overview, Workforce, Attendance, Leave, Recruitment, Payroll, Performance
- **Forecasting**, with underlined tabs: Overview, Headcount, Attrition, Attendance, Leave, Recruitment, Payroll, and a *More* menu with Scenarios, Model performance and History
- **My analytics**, for employees instead of the two above

HR and managers reach My analytics from a link in the Analytics header.

**Flow:** a card or chart on an overview opens its page with the same filters. A mark in a chart opens a panel from the right with the people behind it, and from there a person's own page. The Back button returns to the same place with the same filters.

## 6. How every page is built

1. **Header:** dark icon tile (48 px), "Intelligence" in small text, the title, whose data, "Updated 10:42", and *Export*.
2. **Tabs.**
3. **Filters** in one row: Period, Department, Location, and *More* (employment type, reporting manager; on Workforce also status; on Leave also leave type). Show active filters and "Clear filters".
4. **Figure cards**, 4 per row on a computer, 2 on a phone.
5. **Charts**, 2 per row from 1024 px; the main one takes the full width.
6. **Table.**

**Periods:** last 7, 30 or 90 days, this month, last month, this year, own dates.

**A figure card** holds: icon and label, the large number, the change ("▲ 4% vs previous 30 days") and one line of explanation. The change is green or red **only** when up or down is clearly good or bad. More absence is bad, but a higher headcount is neither: use grey.

## 7. Analytics screens

### A1 Overview

Headcount, Attendance %, On leave today, Attrition. Then insights next to *Headcount over time*. Then *Daily attendance* with *People by department*, *Leave by type* with *Joiners and leavers*, and a table of departments.

**Insights** are up to 5 short sentences made by fixed rules, each with its numbers and a link:

- "Support had 9 absences per 100 expected days. The company had 5."
- "On 14 January, 6 of 24 people in Sales are on leave."
- When there is nothing: "Nothing unusual in this period."

They say what changed, never why, and never name a person.

### A2 Workforce

| Code | Card | What it means | Design for |
|---|---|---|---|
| WF-01 | Total employees | Everyone ever recorded, including people who left | Real data today |
| WF-02 | Active employees (Headcount) | People who work here now | Real data today |
| WF-03 | Inactive employees | People who left or are on hold | Real data today |
| WF-04 | New joiners | People who joined in the period | Real data today |
| WF-05 | Employees on notice | People who resigned and still work here | Real data today |
| WF-06 | Exited employees | People who left in the period | Real data today |
| WF-07 | Employee growth rate | How much headcount grew or shrank in the period | Real data today |
| WF-08 | Retention rate | Of the people here at the start, how many are still here | Real data today |
| WF-09 | Attrition rate | Share of people who left in the period | Real data today |
| WF-10 | Average tenure | How many years people have been here, on average | Real data today |

| Code | Title | Chart | Shows | When clicked | Design for |
|---|---|---|---|---|---|
| WF-C1 | People by department | Donut, max 6 slices + Other; ranked bars when there are more than 6 departments | Slice: department. Value: headcount | Opens the department's people list | Real data today |
| WF-C2 | People by status | Donut | Slice: status. Value: people | Opens the people list with that status | Real data today |
| WF-C3 | Headcount over time | Line | X: month. Y: headcount on the last day | Click a month: joiners and leavers of that month | Real data today |
| WF-C4 | Joiners and leavers | Grouped bars | X: month. Bars: joiners, leavers | Click a bar: the people | Real data today |
| WF-C5 | People by location | Horizontal bars, largest first | Y: location. X: headcount | Filters the page by that location | Real data today |
| WF-C6 | How long people have been here | Histogram | X: under 1, 1–2, 2–3, 3–5, 5–10, 10+ years. Y: people | None for managers; HR opens the people list | Real data today |
| WF-C7 | Employment type | Donut | Slice: full time, part time, contract, intern, consultant | Opens the people list | Real data today |
| WF-C8 | Gender | Donut, HR only, only when every slice has 5 or more people | Slice: gender as recorded, plus Not recorded | None, on purpose | Real data today |

Show Total and Inactive as a line of text, not as cards: "241 records in total: 214 active, 27 inactive". HR also sees **Reasons for leaving** (sorted bars) and, if the company uses it, **People on the bench**. Managers do not see On notice, Gender or Reasons for leaving.

### A3 Attendance

| Code | Card | What it means | Design for |
|---|---|---|---|
| AT-01 | Present today | People who checked in today | Real data today |
| AT-02 | Not checked in / Absent | Expected at work, but no check-in and no leave. After the day is over: Absent | Real data today |
| AT-03 | On leave today | People on approved leave today | Real data today |
| AT-04 | Late arrivals | Check-ins later than the start of the shift plus some minutes | Real data today |
| AT-05 | Early check-outs | Check-outs earlier than the end of the shift minus some minutes | Real data today |
| AT-06 | Attendance percentage | Days present out of days expected. Leave does not lower it | Real data today |
| AT-07 | Average working hours | Hours between check-in and check-out, on average | Real data today |
| AT-08 | Extra hours (overtime) | Hours above the normal shift. Not paid overtime | Real data today |
| AT-09 | Regularisation requests | Requests to correct attendance. The app has none | Later |
| AT-10 | Average daily attendance | People present on a working day, on average | Real data today |

| Code | Title | Chart | Shows | When clicked | Design for |
|---|---|---|---|---|---|
| AT-C1 | Daily attendance | Line | X: day. Y: attendance % | Click a day: who was absent | Real data today |
| AT-C2 | Present, absent and on leave | Stacked bars | X: day or week. Parts: present, on leave, absent | Click a part: the people | Real data today |
| AT-C3 | Attendance by department | Horizontal bars, lowest first | Y: department. X: attendance % | Filters the page by that department | Real data today |
| AT-C4 | Attendance by weekday | Heatmap | X: week. Y: weekday. Colour: attendance % | Hover only | Real data today |
| AT-C5 | Late arrivals over time | Line | X: day or week. Y: late arrivals per 100 check-ins | Click a point: the people | Real data today |
| AT-C6 | How the days were spent | Donut | Slice: present, work from home, on leave, absent | None | Real data today |
| AT-C7 | Hours worked per day | Histogram | X: under 4, 4–6, 6–8, 8–9, 9–10, 10+ hours. Y: days | None | Real data today |
| AT-C8 | Extra hours over time | Area | X: week. Y: extra hours | Click a week: totals per department | Real data today |

Two groups of cards: **Today** (does not follow the period), which also has a card *Working from home*, and **In this period**. On a day off, the first group says "Today is a day off: Republic Day". Before the day is over, say "Not checked in", never "Absent". There is no ranking of people.

No design is needed for regularisation requests (`AT-09`); the app has none.

### A4 Leave

| Code | Card | What it means | Design for |
|---|---|---|---|
| LV-01 | Total leave requests | Requests made in the period | Real data today |
| LV-02 | Approved requests | Requests that were approved | Real data today |
| LV-03 | Pending requests | Requests waiting for an answer now | Real data today |
| LV-04 | Rejected requests | Requests that were rejected | Real data today |
| LV-05 | Leave days taken | Working days of approved leave in the period | Real data today |
| LV-06 | Average leave days per employee | Leave days divided by headcount | Real data today |
| LV-07 | Leave utilisation | Days used out of days given this year | Real data today |
| LV-08 | Average leave balance | Days people can still take this year, on average | Real data today |

| Code | Title | Chart | Shows | When clicked | Design for |
|---|---|---|---|---|---|
| LV-C1 | Leave by type | Donut, max 6 slices + Other | Slice: leave type. Value: days taken | Filters the page by that type | Real data today |
| LV-C2 | Leave over time | Line | X: month. Y: days taken | Click a month: days per type | Real data today |
| LV-C3 | Leave by department | Horizontal bars | Y: department. X: days per person | Filters the page by that department | Real data today |
| LV-C4 | Requests by answer | Donut | Slice: approved, pending, rejected | Opens Leave > Your team with that filter | Real data today |
| LV-C5 | Leave by weekday | Heatmap | X: month. Y: weekday. Colour: people on leave | Hover only | Real data today |
| LV-C6 | Days left | Bars | X: 0, 1–5, 6–10, 11–15, 16+ days. Y: people | HR and managers: the people | Real data today |
| LV-C7 | Used and left, by type | Stacked horizontal bars | Y: leave type. Parts: used, waiting, left | None | Real data today |

Below: loss of pay days per month. *Pending* turns amber when requests have waited too long. Never show the reason for someone's leave. Managers do not see sick leave as its own type.

### A5 Recruitment

**Today:** the box "Recruitment analytics needs jobs, candidates and applications. This HRMS does not record them yet." Below it, real data: the **pre-onboarding pipeline** (people who accepted an offer and are filling in their forms), with cards for In progress, Waiting for HR, and Joining in the next 30 days.

**Later:**

| Code | Card | What it means | Design for |
|---|---|---|---|
| RC-01 | Open positions | Sum of openings of OPEN jobs | Later |
| RC-02 | Total applicants | Applications in the period | Later |
| RC-03 | Candidates in pipeline | Applications not hired, rejected or withdrawn | Later |
| RC-04 | Interviews scheduled | Interviews in the period | Later |
| RC-05 | Offers released | Applications that reached an offer | Later |
| RC-06 | Offers accepted | Offers people said yes to | Later |
| RC-07 | Offers rejected | Offers people said no to | Later |
| RC-08 | Hiring conversion rate | Hired ÷ applicants × 100 | Later |
| RC-09 | Average time to hire | Average days from publishing to hired | Later |
| RC-10 | Pre-onboarding pipeline (offered instead) | People at each step, from invited to employee. Real data today | Real data today |

| Code | Title | Chart | Shows | When clicked | Design for |
|---|---|---|---|---|---|
| RC-C1 | Recruitment funnel | Funnel | Stages from applied to hired | — | Later |
| RC-C2 | Applications over time | Area | X: week. Y: applications | — | Later |
| RC-C3 | Hires by department | Bars | Y: department. X: hires | — | Later |
| RC-C4 | Where candidates come from | Donut | Slice: source | — | Later |
| RC-C5 | Interview to offer | Funnel | Interviewed, offered, accepted | — | Later |
| RC-C6 | Time to hire | Line | X: month. Y: days | — | Later |
| RC-C7 | Pre-onboarding pipeline (offered instead) | Funnel-style bars | Not sent, invited, filling in, sent to HR, changes asked, ready, converted | Opens Onboarding with that stage | Real data today |

### A6 Payroll

**Today:** the box "Payroll analytics needs pay runs. This HRMS does not have them yet." and loss of pay days per month and department.

**Later**, with a lock and "Only people with payroll access see this page". Totals only, never a person:

| Code | Card | What it means | Design for |
|---|---|---|---|
| PY-01 | Total payroll cost | Sum of all pay for the month | Later |
| PY-02 | Gross salary | Pay before deductions | Later |
| PY-03 | Net salary | Pay after deductions | Later |
| PY-04 | Total deductions | Sum of deductions | Later |
| PY-05 | Employer PF contribution | Sum of employer PF | Later |
| PY-06 | Overtime payments | Sum of overtime pay | Later |
| PY-07 | Average salary | Average yearly pay | Later |
| PY-08 | Payroll processing status | Pay runs by state | Later |
| PY-09 | Loss of pay days (offered instead) | Unpaid days per month. Days only, no money | Real data today |

| Code | Title | Chart | Shows | When clicked | Design for |
|---|---|---|---|---|---|
| PY-C1 | Monthly payroll | Line | X: month. Y: cost | — | Later |
| PY-C2 | Payroll by department | Bars | Y: department. X: cost | — | Later |
| PY-C3 | Salary distribution | Histogram | X: salary band. Y: people | — | Later |
| PY-C4 | Parts of the salary | Donut | Slice: basic, HRA, allowances, bonus | — | Later |
| PY-C5 | Payroll status | Donut | Slice: status | — | Later |
| PY-C6 | Overtime cost | Area | X: month. Y: cost | — | Later |
| PY-C7 | Loss of pay days (offered instead) | Bars | X: month. Y: days | Opens Leave > Loss of pay for that month | Real data today |

### A7 Performance

**Today:** a "Not available yet" box for ratings, and goals, with the note "Goals are set by each person. This is not a rating."

| Code | Card | What it means | Design for |
|---|---|---|---|
| PF-01 | Average performance rating | Average final rating | Later |
| PF-02 | Review completion | Completed ÷ all reviews of the cycle × 100 | Later |
| PF-03 | Employees due for review | Reviews not completed | Later |
| PF-04 | High performers | Rating at or above an agreed level | Later |
| PF-05 | Performance distribution | People per rating | Later |
| PF-06 | Goals completed (offered instead) | Goals completed ÷ goals due in the period × 100 | Real data today |
| PF-07 | Goals past their due date (offered instead) | Open goals with a due date before today | Real data today |
| PF-08 | People with an active goal (offered instead) | People with an open goal ÷ headcount × 100 | Real data today |

| Code | Title | Chart | Shows | When clicked | Design for |
|---|---|---|---|---|---|
| PF-C1 | Ratings | Histogram | X: rating. Y: people | — | Later |
| PF-C2 | Rating by department | Bars | Y: department. X: average rating | — | Later |
| PF-C3 | Review completion | Donut | Slice: done, in progress, not started | — | Later |
| PF-C4 | Ratings over time | Line | X: cycle. Y: average rating | — | Later |
| PF-C5 | Ratings per department | Heatmap | X: rating. Y: department. Colour: people | — | Later |
| PF-C6 | Goals by state (offered instead) | Stacked horizontal bars | Y: department. Parts: done, on time, past due | Opens Performance > Goals | Real data today |

### P1 My analytics

Design the phone version first. From top to bottom:

1. Present, home, leave and average hours for the month
2. A small calendar with a mark for each day: present, home, leave, holiday, absent
3. A bar per leave type: "11 of 18 days left"
4. Own leave over the last 12 months
5. Coming leave and holidays
6. Own goals

No comparison with colleagues, no ranking and no score.

## 8. Forecasting screens

### What every forecast says

At the top, in one sentence: **"About 219 people by 31 March, likely between 212 and 226."** Next to it is the accuracy: **Good**, **Fair** or **Low**, with an icon.

Always visible under the title: "Forecasts are estimates based on past data. Do not use them alone to decide about people."

### The forecast chart

This is the key element. Design it first.

| Part | Look |
|---|---|
| What happened | Solid dark line, `#0a2735` |
| Forecast | Dashed blue line, `#3a6fb5` |
| Likely range (8 of 10 cases) | Blue area, 20% strength |
| Wider range (19 of 20 cases) | Blue area, 9% strength |
| Start of the forecast | Thin vertical line, "Forecast starts", and a slightly grey background after it |
| Already planned, such as people with a joining date | Small hollow diamonds on the line |
| Your scenario | Dashed amber line with long steps, `#d97706`, with no range |

It must still be clear in black and white. The tooltip is a sentence: "April 2027 · about 219 people · likely between 212 and 226". The size is 380 px high on a computer and 280 px on a phone.

**How far ahead:** 30 days, 90 days, 6 months, 12 months, or own. Choices the data cannot support are visible but off, with the reason: "Needs 24 months of history. You have 14."

### F1 Overview

One card per forecast: value, range, accuracy, date and a small chart. Or, without enough data, a progress bar: "7 of 12 months. Ready around June 2027." Below: the large chart of the chosen card, the last runs, and a link to Scenarios.

### F2 to F5

Sentence, chart, then side by side **Why this forecast** and **How good is it**, then a table of months with the likely range.

- **Headcount** also has expected joiners and leavers, and a department table.
- **Attrition** is for HR only. It shows groups, never names, scores or "people at risk", and says: "This is about groups. It does not say who will leave."
- **Attendance** also has the people expected at work for the next 14 days.
- **Leave** also has a heatmap of the next 8 weeks with approved leave.

**Why this forecast** answers in plain words: How was it made? Why this method? What did it see? Is there a yearly pattern? How good was it before? What can go wrong?

### F8 Scenarios

Assumptions on the left (people to hire and when, attrition, attendance, a department's growth), the result on the right: "Forecast 220 · Your scenario 238 · +18". Each assumption has a slider and a number box. Scenarios can be saved, and up to 3 compared.

Amber is the colour of scenarios everywhere, with this line at the top: "You are changing assumptions. This is not a forecast."

### F9 Model performance

For HR leads who want to check the quality. A table of methods with their errors, each with a plain explanation, for example "Usually off by about 3 people". Percent error can be "Not available for this series"; design that cell.

### F10 History

A table of past forecasts, and a chart of forecast against what happened: "In 7 of 9 months, the real value was inside the likely range."

### F6 and F7

"Not available yet" today, in the same style as A5 and A6.

## 9. States to draw

Draw these once as a pattern, and in place on A1 and F2.

| State | Example text |
|---|---|
| Loading | Grey shapes of the page |
| Updating after a filter | Old chart at half strength, thin moving line |
| Empty | "No leave in this period." + Clear filters |
| Group too small | "Hidden: fewer than 10 people. This protects their privacy." |
| No earlier period | The number without a change |
| Not available yet | "This needs recruitment data, which the HRMS does not have yet." |
| Not enough data | "You have 7 of 12 months. Ready around June 2027." |
| Forecast waiting or running | The old forecast stays, with "A new forecast is being made" |
| Forecast failed | "The forecast could not be made: 3 weeks of attendance are missing." + Try again |
| Forecast is old | "Made 45 days ago. Newer data is available." |
| Low accuracy | Amber line above the chart |
| Error in one card | "This chart could not be loaded." + Try again; the rest works |
| Manager without a team | "Nobody reports to you yet. HR sets this on each person's profile." |
| Too many downloads | "Too many downloads. Try again in a few minutes." |

## 10. Charts

- **Donut** for up to 6 parts, with the total in the middle and a list with numbers beside it. The brief also mentions pies; use the donut for all, so there is one style. More than 6 parts: sorted horizontal bars.
- **Lines** are straight between points, 2 px. A missing day is a gap, not zero.
- **Bars** start at 0 and have 4 px round corners at the end only.
- **Heatmap** in one colour from light to dark, with a key.
- **Stages** as horizontal bars from the same left edge, not a funnel shape.
- Never two scales in one chart, and never 3D.
- Every chart card has a title, one line that says what is counted and when, a legend for two or more series, a tooltip, and a menu with *View as table* and *Download CSV*.
- A thing keeps its colour on every screen.

Test each chart with 1, 6 and 40 departments, long names, zeros, and a team of 6.

## 11. Look

**Font:** Plus Jakarta Sans. Page title 24 px semibold (20 px on phones), card title 15 px semibold, large figure 28 px semibold, text 14 px, small 12 px. Numbers of equal width.

| Colour | Hex | For |
|---|---|---|
| Ink | `#0a2735` | Text, sidebar, icon tile |
| Brand | `#3a5a8c` | Buttons, links, single lines and bars |
| Brand tint | `#e8eef7` | Small icon tiles |
| Page | `#f4f6f8` | Background |
| Line | `#e5e7eb` | Borders |
| Muted | `#4b5563` | Secondary text |
| Good | `#00bc7d`, text `#006045` on `#ecfdf5` | With an icon or words |
| Attention | `#fe9a00`, text `#973c00` on `#fffbeb` | With an icon or words |
| Problem | `#fb2c36`, text `#c10007` on `#fef2f2` | With an icon or words |

**Colours for groups in charts, always in this order:** `#3a6fb5`, `#d97706`, `#0f9f8f`, `#8b5cf6`, `#e0527a`, `#6b9b1e`, and grey `#99a1af` for Other. They were tested for colour blindness. If you want other colours, tell us, and we test the new set.

**From light to dark, for heatmaps:** `#e8eef7`, `#c9d8ee`, `#9db8e0`, `#6b86b3`, `#3a5a8c`, `#2e4a75`.

**Shapes:** white cards, 1 px border, 16 px corners, no shadow. Buttons and filters are fully round, 36 to 40 px high. 20 px between cards. Icons from Lucide.

**Space:** content up to 1920 px wide, sidebar 240 px, top bar 56 px.

## 12. Sizes

| Frame | Width | Notes |
|---|---|---|
| Phone | 390 px | Cards 2 per row, one chart per row, filters in a sheet from the bottom, tabs scroll sideways |
| Tablet | 820 px | Sidebar closed, one chart per row |
| Desktop | 1440 px | Sidebar open, 4 cards per row, 2 charts per row |

Nothing may break between 360 and 1920 px.

## 13. Accessibility

WCAG 2.2 AA. Text contrast 4.5:1, chart marks 3:1. Never colour alone. A visible focus ring (2 px brand colour). Touch areas 44 px. Every chart has a table with the same numbers. The order for the keyboard is the order on the page. Everything works with less motion.

## 14. Words

Simple English, short sentences. "People", not "resources". "Left", not "terminated". Forecasts say "about", "likely" and "expected", never "will". Errors say what to do next.

## 15. Inspiration, and what to take from it

| Product | Take | Leave |
|---|---|---|
| Linear | Calm pages, quick filters, strong type | Dark look |
| Stripe Dashboard | Figure with change and period, clear charts, good tooltips | Money words |
| Deel, Rippling | Friendly HR words, clear team scope | Marketing panels |
| Workday | Going from a total to the people behind it | Crowded pages |

Do not copy their screens or graphics.

## 16. Components

| Group | Components |
|---|---|
| Page | Header, tabs, filter bar, date picker, export menu, "Not available yet", empty box |
| Figures | Figure card, change badge, insight, table |
| Charts | Chart card (the frame), line, area, bars (horizontal, grouped, stacked), donut, histogram, heatmap, stage bars |
| Forecast | Forecast chart, picker for how far ahead, summary card, accuracy badge, explanation, method comparison, scenario builder, scenario comparison, history table |
| Personal | My attendance, my leave, coming up |

Each needs: normal, hover, focus, loading, empty and error.

## 17. What we need from you

1. **First, for approval before the rest:** A1 at 1440 and 390 px, and F2 at 1440 px with the forecast chart.
2. All screens of priority 1 and 2 at 390 and 1440 px, and A1, A3 and F2 also at 820 px.
3. A1 and A3 as a Manager sees them.
4. The states of section 9.
5. The components of section 16 as a library with variants, using the colour names of section 11.
6. A clickable flow: A1 → A3 → panel with people; F1 → F2 → F8.
7. Notes for developers where behaviour is not obvious: sizes, what happens with long text, and the order for the keyboard.
8. Icons and graphics that are not in Lucide, as SVG.

Please deliver in Figma, with one page per screen and names that start with the screen code, such as `A3 Attendance / 1440 / Manager`.

## 18. Check before you hand it over

- Can you tell a forecast from a fact in black and white?
- Does each number say what, whose and when?
- Is there a design for no data, little data and one person?
- Does a Manager's version leave no strange gaps?
- Is each text short enough for a 390 px phone?
- Is all sample data marked as sample data?

## 19. Still open

These may change parts of the design. Start anyway with the assumption on the right.

| Question | Assume |
|---|---|
| Do pages without data appear in the menu? | Yes, for HR, with "Not available yet" |
| From how many minutes is an arrival late? | 15, set by each company |
| Is there a risk score per employee? | No |
| Does a manager see everyone below them, or direct reports only? | Everyone below them |
