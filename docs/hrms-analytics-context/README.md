# HR Analytics and Forecasting: context documents

These documents are the plan, written before any code. **HR Analytics and HR Forecasting are now built.** What was built, and where it differs from the plan: [implementation-notes.md](implementation-notes.md).

**State of the app when the plan was written:** branch `feature/role-analytics`, the same as `main` at commit `061ecc8`, read on 30 December 2026. The Sandbox (PR #68) and Email templates (PR #67) were not merged yet; what they change for this project is listed in [existing-hrms-analysis.md](existing-hrms-analysis.md#8-open-pull-requests-that-matter).

## Start here

| You are | Read |
|---|---|
| The UI/UX designer | [ui-designer-handoff.md](ui-designer-handoff.md). It stands on its own. Use the others to look things up |
| The product owner | The five findings below, then [product-requirements.md](product-requirements.md#8-decisions-needed) |
| A developer | [existing-hrms-analysis.md](existing-hrms-analysis.md), then [api-data-contracts.md](api-data-contracts.md) |

## What we are making

A multi-company HRMS built as one Next.js app with a PostgreSQL database. It has an **Analytics** page today that only says "Coming soon". Two modules replace and extend it:

1. **HR Analytics** shows what is happening and what happened: people, attendance, leave, goals and pre-onboarding.
2. **HR Forecasting** estimates what is likely to happen next, shows how sure it is, and lets HR try "what if" scenarios.

Both show only what the signed-in person may see. An employee sees only their own figures, a manager their own team, and HR the whole company.

## Five findings that shape everything

1. **Recruitment, payroll and performance reviews have no data.** The tables exist, but no screen fills them; Recruitment and Compensation say "Coming soon", and so does the Reviews tab. Their analytics and forecasts cannot be real until those modules exist. The screens are specified, with an honest "not available yet" state, and we offer three real alternatives: the pre-onboarding pipeline, loss of pay days, and goals.
2. **People, attendance and leave are well supported.** The rules for working days, holidays, half days, leave and absence already exist and must be reused, so that Analytics never disagrees with the other pages.
3. **History is short, and past exits may be missing.** Exits are recorded only when someone is offboarded in the app, and the employee import does not bring in people who left. Older headcount can look too low and older attrition like zero.
4. **Forecasting must be modest at first.** Monthly forecasts need about two years of data. The design therefore has a full "not enough data yet" state for each forecast. Heavy algorithms (XGBoost, Prophet, LSTM) are not justified by this amount of data.
5. **The permission list in `lib/rbac.ts` is not used anywhere.** Access is decided by role checks in each page and query. The new modules need one shared access function, described in [role-permission-matrix.md](role-permission-matrix.md).

## Documents

| # | Document | What it holds |
|---|---|---|
| 1 | README.md | This page |
| 2 | [existing-hrms-analysis.md](existing-hrms-analysis.md) | How the app works today, which data exists, the data availability matrix, technical limits |
| 3 | [product-requirements.md](product-requirements.md) | Goals, users, journeys, requirements, decisions needed |
| 4 | [analytics-dashboard-specification.md](analytics-dashboard-specification.md) | Every figure and chart, formulas, filters, insights, export |
| 5 | [forecasting-dashboard-specification.md](forecasting-dashboard-specification.md) | Forecasts, methods, tests, scenarios, history |
| 6 | [role-permission-matrix.md](role-permission-matrix.md) | The five roles and what each may see and do |
| 7 | [design-system.md](design-system.md) | Colours, type, spacing and patterns already in the app |
| 8 | [component-inventory.md](component-inventory.md) | Each component, its states and its data |
| 9 | [screen-by-screen-ui-specification.md](screen-by-screen-ui-specification.md) | Each screen in detail |
| 10 | [chart-visualization-guidelines.md](chart-visualization-guidelines.md) | How charts look and behave |
| 11 | [api-data-contracts.md](api-data-contracts.md) | Proposed endpoints and stored data. Nothing here exists yet |
| 12 | [ui-designer-handoff.md](ui-designer-handoff.md) | The complete briefing for the designer |

## Codes used in all documents

- **Figures:** `WF` workforce, `AT` attendance, `LV` leave, `RC` recruitment, `PY` payroll, `PF` performance, `EX` extra. Example: `WF-09` is the attrition rate.
- **Charts:** the same with a C, for example `AT-C4`.
- **Screens:** `A1` to `A7` analytics, `P1` my analytics, `F1` to `F10` forecasting.
- **Availability:** *Already supported* means that the data and its rule exist and only the page is missing. *Requires backend changes* means that the data exists but a new rule or calculation is needed. *Requires new database fields*, *Requires additional historical data* and *Not currently supported* mean what they say.

## Rules for both modules

- No invented numbers, in the app or in demo screens that look real. When there is no data, say so.
- No new roles. The five roles stay as they are.
- The server decides what a person may see. Hiding something on the screen is never the protection.
- A forecast is an estimate. It never decides anything about a person.
