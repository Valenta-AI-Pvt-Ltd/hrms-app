# Roles and permissions

Uses the five roles that exist: `SUPER_ADMIN`, `HR_ADMIN`, `HR_MANAGER`, `MANAGER` and `EMPLOYEE`. No role is added or renamed.

## 1. Scope: whose data

| Role | Scope | Where it comes from |
|---|---|---|
| Super Admin, HR Admin, HR Manager | The whole company | `orgId` of the signed-in person |
| Manager | **Everyone below them** in the reporting line, not themselves | `everyoneUnder()`, already used for attendance and loss of pay |
| Employee | Only themselves | `employeeId` of the signed-in person |

- Scope follows the **reporting line, not the department**. A manager whose team is spread over two departments sees those people and nobody else from either department.
- Being head of a department gives no extra access. Today it gives none in the app.
- A user with the role Manager and nobody below them gets an empty team, not the company.
- A user without an employee record has no "My analytics".
- An employee who has people reporting to them but has the role Employee sees only their own data here.

## 2. Screens

| Screen | Super Admin | HR Admin | HR Manager | Manager | Employee |
|---|---|---|---|---|---|
| A1 Overview | Yes | Yes | Yes | Team | No |
| A2 Workforce | Yes | Yes | Yes | Team | No |
| A3 Attendance | Yes | Yes | Yes | Team | No |
| A4 Leave | Yes | Yes | Yes | Team | No |
| A5 Recruitment | Yes | Yes | Yes | No | No |
| A6 Payroll | Yes | Only if given | Only if given | No | No |
| A7 Performance | Yes | Yes | Yes | Team | No |
| P1 My analytics | Own | Own | Own | Own | Own |
| F1 Forecast overview | Yes | Yes | Yes | Team | No |
| F2 Headcount | Yes | Yes | Yes | Team ¹ | No |
| F3 Attrition | Yes | Yes | Yes | No ² | No |
| F4 Attendance | Yes | Yes | Yes | Team ¹ | No |
| F5 Leave | Yes | Yes | Yes | Team ¹ | No |
| F6 Recruitment | Yes | Yes | Yes | No | No |
| F7 Payroll | Yes | Only if given | Only if given | No | No |
| F8 Scenarios | Yes | Yes | Yes | No | No |
| F9 Model performance | Yes | Yes | View | No | No |
| F10 Forecast history | Yes | Yes | Yes | Team | No |

¹ Only for teams of 10 or more people on average. Otherwise: "Your team is too small for a forecast."
² In a small team, an attrition forecast points at individuals.

## 3. Figures and charts

| What | Super Admin | HR Admin | HR Manager | Manager | Employee |
|---|---|---|---|---|---|
| Headcount, joiners, leavers, growth | Company | Company | Company | Team | No |
| Attrition and retention rates | Company | Company | Company | Team of 10 or more | No |
| Employees on notice | Yes | Yes | Yes | No ³ | No |
| Gender (`WF-C8`) | Yes | Yes | Yes | No | No |
| Reasons for leaving (`EX-01`) | Yes | Yes | Yes | No | No |
| Attendance rates and charts | Company | Company | Company | Team | Own |
| Late, early and extra hours | Company | Company | Company | Team | Own |
| Leave totals and charts | Company | Company | Company | Team | Own |
| Leave balances | Company | Company | Company | Team | Own |
| Sick leave as its own group | Totals | Totals | Totals | No: shown as "Leave" | Own |
| Pre-onboarding pipeline | Yes | Yes | Yes | No | No |
| Loss of pay days | Company | Company | Company | Team | Own |
| Pay figures, when they exist | Yes | Only if given | Only if given | No | No |
| Goals | Company | Company | Company | Team | Own |
| Ratings, when they exist | Company | Company | Company | Team | Own |
| Comparing departments | Yes | Yes | Yes | Only their own people | No |
| Insights | Company | Company | Company | Team | No |
| Opening a list of people | Yes | Yes | Yes | Team | No |

³ Resignation dates are visible only to HR and the person today. This keeps that rule.

## 4. Actions

| Action | Super Admin | HR Admin | HR Manager | Manager | Employee |
|---|---|---|---|---|---|
| Export analytics | Yes | Yes | Yes | Team | No |
| Export pay figures | Yes | Only if given | No | No | No |
| Run a forecast now | Yes | Yes | No | No | No |
| Make and save scenarios | Yes | Yes | Yes | No | No |
| Change analytics settings: late minutes, history start date | Yes | Yes | No | No | No |
| Change forecast settings: schedule, methods, retraining | Yes | No | No | No | No |
| Give the payroll permission | Yes | No | No | No | No |

## 5. Permission names

`lib/rbac.ts` already lists permissions in the form `analytics:read`, but nothing uses them. Two choices ([decision 5](product-requirements.md#8-decisions-needed)):

- **Recommended:** use the names you suggested (`analytics.workforce.view` and so on) in that same file, as a fixed list per role, checked by one shared function for these modules. The rest of the app stays as it is.
- Rebuild access for the whole app on permissions. This is a separate project.

| Permission | Super Admin | HR Admin | HR Manager | Manager | Employee |
|---|---|---|---|---|---|
| analytics.view | ✓ | ✓ | ✓ | ✓ | |
| analytics.workforce.view | ✓ | ✓ | ✓ | ✓ | |
| analytics.attendance.view | ✓ | ✓ | ✓ | ✓ | |
| analytics.leave.view | ✓ | ✓ | ✓ | ✓ | |
| analytics.recruitment.view | ✓ | ✓ | ✓ | | |
| analytics.payroll.view | ✓ | given | given | | |
| analytics.performance.view | ✓ | ✓ | ✓ | ✓ | |
| analytics.export | ✓ | ✓ | ✓ | ✓ | |
| analytics.configure | ✓ | ✓ | | | |
| forecasting.view | ✓ | ✓ | ✓ | ✓ | |
| forecasting.workforce.view | ✓ | ✓ | ✓ | ✓ | |
| forecasting.attrition.view | ✓ | ✓ | ✓ | | |
| forecasting.attendance.view | ✓ | ✓ | ✓ | ✓ | |
| forecasting.leave.view | ✓ | ✓ | ✓ | ✓ | |
| forecasting.recruitment.view | ✓ | ✓ | ✓ | | |
| forecasting.payroll.view | ✓ | given | given | | |
| forecasting.run | ✓ | ✓ | | | |
| forecasting.configure | ✓ | | | | |
| forecasting.model_performance.view | ✓ | ✓ | ✓ | | |
| forecasting.history.view | ✓ | ✓ | ✓ | ✓ | |
| forecasting.scenario.run | ✓ | ✓ | ✓ | | |
| analytics.personal.view | ✓ | ✓ | ✓ | ✓ | ✓ |

A permission says **what kind** of data. Scope (section 1) says **whose**. Both are always checked.

`forecasting.personal.view` is left out on purpose. A forecast about one person is not useful and not fair to them. Their coming approved leave is a fact and is shown in My analytics.

*given*: nobody has it at first. A Super Admin gives it to a person. The app has no such per-person permission today; it is needed only when pay data exists.

## 6. Where it is enforced

| Layer | What it does |
|---|---|
| Sidebar | Shows Analytics and Forecasting only to those who can open them. Employees get "My analytics" |
| Page | Checks role and permission. If not allowed: "Page not found", as elsewhere in the app |
| Component | A card the person may not see is not sent to the browser, not merely hidden |
| API and server functions | Check again. The company comes from the session, never from the request |
| Database query | Always limited by `orgId` and the list of employee ids in scope |

### Rules against changed requests

1. Scope is worked out from the session on every request. A department, location, manager or employee id in the request can only make the result **smaller**.
2. An id outside the scope gives the same answer as one that does not exist.
3. Cached results are stored per company **and** scope. A manager never gets a cached company result.
4. Forecasts are stored per scope, and reading one checks its scope again.
5. Exports use the same functions as the screen.
6. The HR assistant gets no access to these modules in the first version.

### Protection of small groups

- Rates need 10 or more people. Personal attributes need 5 or more in every group.
- If one group is hidden, the total next to it must not give its size away: hide the next smallest group too.

### Audit

Written to the audit log that exists: each export, each forecast started by hand, changes of settings, giving or removing the payroll permission, and each opening of a pay screen.

## 7. Tests this needs

- Each role against each screen, API and export.
- A manager who sends another team's department, employee id or forecast id.
- A manager with nobody below them, and one whose reporting line goes in a circle.
- A person whose role changed a moment ago.
- Two companies with the same department names.
- Small groups, including working out a hidden number from the total.
