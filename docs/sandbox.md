# Sandbox

For developers who work on the sandbox. A sandbox lets an admin try new settings on made-up people, compare them with the real company ("production" here), and publish only the changes they choose.

## How it works

A sandbox copy is a **second, hidden organization**. Its `organizations.sandboxOfId` points at the real company. Every table and query in the app is already limited to one `orgId`, so a copy is separate without changes to each module, and the normal screens work inside it as they are.

- The copy gets the **configuration** only. No employee, leave request, document or other record of a real person is copied.
- It gets six made-up people, one or two for each role. They have no password and an address ending in `.invalid`.
- A company has one open sandbox at a time (`sandboxes.activeKey` is unique).
- `sandbox_items` links each copied record to the real one and keeps the value it had when it was copied (the *base*).

We chose this over a `sandbox` flag on every table, because one forgotten filter there would show or change real data. We chose it over a separate database, because that needs its own hosting, migrations and sign-in.

### Going in and out

`enterSandbox`, `actAs` and `leaveSandbox` make a one-time ticket (60 seconds, stored as a hash). The server uses it at once to change the whole session into a test person. The session also holds the real admin's id. On every request `requireActor` checks that this admin is still active, still a Super Admin or HR Admin of the owning company, and has not reset their password. If not, the session ends. If only the sandbox was archived or reset, `closedSandbox` lets the admin go back to their own account through `/sandbox-closed`, without signing in again.

`lib/session-cookie.ts` belongs to this. The proxy used to renew the session cookie on every request, which could put the previous person back right after a switch. It now renews it only when a whole page loads.

After a switch the browser must load the new page from scratch (`components/sandbox/use-move.ts`), so nothing cached from one company shows in the other.

### Rules to keep

1. Send email with `sendOrgMail(orgId, mail)`, never `sendMail`. Emails of a sandbox go to `held_emails`. A test fails if another file uses `sendMail`.
2. A job or lookup that goes over all companies must leave out copies: `sandboxOfId: null`.
3. Only `server/sandbox/writer.ts` writes configuration for this feature, and only to `actor.orgId`.
4. Never set `sandboxOfId` to null on a copy. It would become a normal company.

## Who may do what

| | Super Admin | HR Admin | Others |
|---|---|---|---|
| Open, edit, compare, validate, mark as testing | Yes | Yes | No |
| Solve a conflict, bring in production changes, read history and held emails | Yes | Yes | No |
| Create, publish, undo, reset, archive | Yes | No | No |

The checks are in `server/sandbox/core.ts` (`mustManage`, `lockedChange`). The screens only hide what would be refused.

## What can be published

| Area | What |
|---|---|
| Company | Name, domain, country, currency, time zone |
| Settings | Weekend days, timesheet rows, who approves leave and timesheets, approval reminder, check-in location rule, AI assistant, date format |
| Structure | Departments (name and code), locations |
| Leave | Leave types, except those the app makes itself |
| Holidays | All |
| Onboarding | The access table |
| Help desk | Ask Us categories and FAQs |

Everything else can be tried but stays in the sandbox: people, roles, leave requests, attendance, candidates, clearance signers, and the head and parent of a department.

To add a type: add it to `ITEM_TYPES`, load it in `config.ts`, write it in `writer.ts`, check it in `lib/sandbox-validate.ts`, and copy it in `core.ts`.

## Compare, validate, publish, undo

**Compare** uses three versions: the base, production now and the sandbox now. Only what the sandbox changed is offered. When both sides changed a record, it is a conflict and somebody has to choose.

**Validate** checks production as it would be after the change. Errors stop a publish, warnings do not. The result counts only while the changes stay the same.

**Publish** runs in one Serializable transaction under the company's lock: every chosen change goes in, or none.

- Each change carries a `rev`, which differs as soon as either side changes. An out-of-date review is refused.
- The checks run again inside the transaction.
- A failed attempt is recorded separately, with a message that holds no personal details.

**Undo** puts back the values from before, as a new entry in the history. What it cannot do:

- A change that somebody edited in production afterwards is left as it is.
- A deleted record comes back as a new record. People who were in it are not put back.
- A new leave type that people already have a balance for is archived, not removed.
- Leave that was requested in the meantime is not counted again.
- Somebody who already used more days than the earlier allowance keeps the published one. For leave given in parts (half-yearly or monthly) the leave type stays as it is, until their leave is changed or they get extra days. The review, the result and the history all say so; names are shown to the admin but not kept in the history.

**Reset** makes a new copy. The old one stays in the database but cannot be opened.

## Status

Worked out each time, never stored: Draft (no changes), Active (changes not validated), Testing (marked by a person), Ready for deployment (these exact changes passed), Published (nothing left to publish), Archived. The version is *copy number*.*number of publishes*.

## Server actions

All are in `server/actions/sandbox.ts` and return `{ ok, message, data? }`. There is no public REST API.

| Action | Input | `data` |
|---|---|---|
| `createSandboxAction` | `{ name, description }` | |
| `enterSandboxAction`, `actAsAction`, `leaveSandboxAction` | –, `userId`, `"dashboard"` or `"changes"` | Address to load |
| `validateSandboxAction` | | Checks |
| `resolveConflictAction` | `key, rev, "production"` or `"sandbox"` | |
| `updateFromProductionAction` | | |
| `setTestingAction` | `true` or `false` | |
| `reviewPublishAction` | `[{ key, rev }], applyAllowances` | Checks |
| `publishAction` | `{ chosen, note, applyAllowances }` | |
| `previewUndoAction` | `deploymentId` | `{ rev, steps }` |
| `undoPublishAction` | `deploymentId, rev` | |
| `resetSandboxAction`, `archiveSandboxAction` | `sandboxId` | |

The first argument of each is the workspace's `orgSlug`.

## Releasing

1. Run `npm run db:deploy` before the new code goes live. The migration `20270114090000_sandbox` only adds: one empty column and seven tables.
2. Deploy the code. No new environment settings are needed.

To go back, deploy the earlier code and leave the tables in place. The earlier code does not know about copies, also not archived ones, so its scheduled jobs would run for them too. Emails to the test people cannot arrive anywhere, but a candidate added in a sandbox with a real address could get one. Remove those candidates before going back.

## Limits

- Scheduled jobs do not run in a sandbox.
- Email templates cannot be tried or published in a sandbox. Its held emails use the real company’s published templates, but never its extra To and CC people.
- Old copies stay in the database after a reset or archive. There is no clean-up job yet.
- An admin can still type a real person's details into a sandbox. The page asks them not to.
- Uploaded files of a sandbox go to the same file storage as everything else, under the copy's own id.
- AI assistant calls in a sandbox count against the real company’s quota.

## Not in the HRMS yet

These parts of the original request need the feature itself first, so the sandbox does not show them:

- Approvals with several levels or conditions
- Custom employee fields and a form builder
- Shift setup, and settings for late arrival (these are fixed in the code)
- Leave eligibility rules and half-day settings
- Editable onboarding and clearance steps
- Custom roles and permissions, other than the onboarding access table
- Payroll
