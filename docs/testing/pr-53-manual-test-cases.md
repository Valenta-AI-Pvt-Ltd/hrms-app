# PR #53 "Hr desk": manual test script (click-through)

How to use this sheet: log in as the role named in each case, follow the steps in the browser exactly, and compare with "You should see". Mark each case **Pass / Fail / Blocked** in the last column and write what you actually saw when it fails. Cases marked **KNOWN BUG #n** are expected to fail on the current build. Run them anyway and record the result, so we know when the fix lands.

Base URL: `http://localhost:3000/<org>` (replace `<org>` with your workspace slug, for example `acme`). Menu paths are shown like **Sidebar > HR Desk**.

## 0. Test accounts and data (set up once, as Super Admin)

Create these people from **Sidebar > Employees > Add employee** (note the Employee ID of each):

| Nickname | Role | Reporting manager | Used for |
|---|---|---|---|
| **SA-Top** | Super Admin | *No manager* | Super Admin with nobody above |
| **SA-Under** | Super Admin | Mona | Super Admin with a manager |
| **Mona** | Manager | SA-Top | Team manager |
| **Eva** | Employee | Mona | Normal employee |
| **Ravi** | Employee | Mona | Second employee in Mona's team |
| **Hina** | HR Admin | *No manager* | HR |
| **Hari** | HR Manager | *No manager* | Second HR user |
| **Omar** | Employee | *No manager* | Someone outside Mona's team |

Also have: leave types *Casual Leave (CL)*, *Sick Leave (SL)*, *Earned Leave (EL)*, *Bereavement Leave*, *Maternity Leave* with at least 10 days balance each; a small PDF (< 1 MB), a PDF bigger than 5 MB, and a `.exe` or `.zip` file. Use a separate browser profile or incognito window per person so you can switch quickly.

Priority: P1 = must pass before merge, P2 = should pass, P3 = nice to have.

---

## 1. Menu and top bar

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| NAV-01 | HR Desk in the menu for everyone | Eva, then Mona, then Hina, then SA-Top | 1. Log in. 2. Look at the left sidebar. | **HR Desk** item (speech-bubble icon) appears between Engagement section and **IT & Assets** for every role. Clicking it opens `/<org>/hr-desk`. | P1 | positive / permission | |
| NAV-02 | Account menu moved to the top bar | Eva | 1. Look at bottom of sidebar. 2. Click your avatar/name at the top-right of the page. | Sidebar no longer has the name/avatar block at the bottom. Top-right menu opens with **My profile**, **Personal preferences**, **Password and security**, **Sign out**. Each link opens the right page; **Sign out** goes to the login page. | P1 | positive | |
| NAV-03 | Account menu closes with Esc / outside click | Eva | 1. Open the top-right account menu. 2. Press **Esc**. 3. Open again, click anywhere on the page. | Menu closes both times; focus returns to the avatar button after Esc. | P3 | edge | |
| NAV-04 | Sidebar on phone and desktop | Eva | 1. Desktop width (> 1024 px): check sidebar. 2. Resize to phone width (or DevTools 375 px). 3. Tap the menu button, then tap a link. 4. With the menu closed, press **Tab** a few times. | Desktop: sidebar always visible, no close button. Phone: menu slides in, closes after following a link. When closed, Tab never lands on hidden menu links. | P2 | positive / edge | |
| NAV-05 | Old Onboarding / Offboarding links redirect | Hina | 1. Open `/<org>/onboarding`. 2. Open `/<org>/offboarding`. | First goes to **HR Desk > Onboarding** (`/hr-desk/onboarding`), second to **HR Desk > Clearance** (`/hr-desk/clearance`). No "module is being built" page. | P2 | positive | |

## 2. HR Desk: support requests (`/<org>/hr-desk`)

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| HRD-01 | Employee raises a request | Eva | 1. **Sidebar > HR Desk**. 2. Click **Raise a request**. 3. Check the top of the form shows *Eva #code* and "Reporting to: Mona". 4. Date and time: now. HR category: **Payroll**. Priority level: **High**. Description: `My November payslip shows wrong PF amount`. Proposed solution: `Recalculate PF`. Attach the small PDF. Leave **Private to HR** unticked. 5. Click **Submit**. | Success message; request appears at top of the list with status **Open**, category Payroll, priority High, the file name. Figures: Total +1, Open +1, High priority +1. Hina and Hari each get a bell notice "New HR request: Eva …: Payroll, High priority". | P1 | positive | |
| HRD-02 | Required fields | Eva | 1. **Raise a request**. 2. Leave HR category on *Select* and Description empty. 3. Click **Submit**. 4. Type Description `abc` (3 chars) and submit. | Browser blocks submit and highlights the empty required fields; a 3-character description is refused (minimum 5). Nothing is saved. | P2 | negative | |
| HRD-03 | Date in the future / too old | Eva | 1. **Raise a request**, fill valid fields. 2. Set Date and time to tomorrow, **Submit**. 3. Set it to 13 months ago, **Submit**. | "The date and time cannot be in the future" and "The date cannot be more than a year ago". Nothing saved. | P2 | negative | |
| HRD-04 | Attachment limits | Eva | 1. **Raise a request** with valid fields. 2. Attach the > 5 MB PDF, **Submit**. 3. Attach the `.exe`/`.zip` file, **Submit**. | "The file is larger than 5 MB" and a wrong-file-type message. Nothing saved. | P2 | negative / security | |
| HRD-05 | Submit and new | Eva | 1. **Raise a request**, fill valid fields. 2. Click **Submit and new**. | Request is saved, form stays open and empty (file field cleared) for the next one. | P3 | positive | |
| HRD-06 | Private request is hidden from the manager | Eva, then Mona | 1. As Eva raise a request, category **Others**, description `Personal matter for HR only`, tick **Private to HR** (help text changes to "Only HR and the employee can see this request"). Submit. 2. Log in as Mona, **HR Desk**, view "My team" / team view. 3. Search for `Personal matter`. | Eva sees it with a "Private" mark. Mona does **not** see it anywhere, and the counts do not include it. Mona still sees Eva's non-private Payroll request from HRD-01. | P1 | security / permission | |
| HRD-07 | Other employees cannot see it | Omar | 1. **HR Desk**. 2. Search `payslip`. 3. Open `/<org>/hr-desk?open=<id of Eva's request>` (copy the id from Eva's link). | Nothing of Eva's is listed; opening by link shows nothing / not found. "All data" option is not offered to Omar. | P1 | security | |
| HRD-08 | Employee cannot raise for someone else | Eva | 1. **Raise a request**. | No Employee picker: the form is always for Eva. | P2 | permission | |
| HRD-09 | HR raises a request for an employee | Hina | 1. **HR Desk**, **Raise a request**. 2. Employee: type `Ravi`, pick him. 3. Category **Leave**, description `Leave balance correction`, Submit. | Saved for Ravi; list shows "raised by Hina". Ravi gets notice "HR raised a request for you". | P2 | positive | |
| HRD-10 | HR answers and completes | Hina | 1. **HR Desk**, open Eva's Payroll request. 2. Status **In progress**, **Save response**. 3. Status **Completed** with empty "Resolution or comments", **Save response**. 4. Resolution: `PF corrected, revised payslip sent`, **Save response**. | Step 2 saves; Eva gets "HR updated your request". Step 3 refused: "Write how it was resolved before you complete it". Step 4 saves; status Completed, "HR response by: Hina"; Eva gets "HR completed your request"; Resolved figure +1. | P1 | positive / negative | |
| HRD-11 | Save without changes | Hina | Open a request and click **Save response** without changing anything. | "Nothing was changed". | P3 | edge | |
| HRD-12 | Two HR users edit at once | Hina and Hari (two windows) | 1. Both open the same Open request. 2. Hina sets In progress, saves. 3. Hari (without reload) sets Completed with a resolution, saves. | Hari gets "This request was just changed. Reload the page." Hina's change is kept. | P2 | edge | |
| HRD-13 | Employee rates a completed request | Eva | 1. **HR Desk**, open the completed Payroll request. 2. Under "Rate your experience with HR support" choose 4 stars. | Rating saved and shown. Rating is not offered on Open / In progress requests, and not on other people's requests. | P2 | positive / permission | |
| HRD-14 | Non-HR cannot answer | Mona | Open Eva's (non-private) request. | Mona sees the details but has no status / resolution fields or **Save response** button. | P1 | permission | |
| HRD-15 | Filters, search, paging | Hina | 1. Click the Filter button. 2. HR category **Payroll**, Priority **High**, Attachment **With file**, Apply. 3. Clear all. 4. Search `#<Eva's code>`. 5. Set page size 50. | Only matching rows each time; the filter button shows the number of filters in use; Clear resets the list; URL updates so refresh keeps the filters. | P2 | positive | |
| HRD-16 | Filter date range From after To | Hina | Filter **Raised on** From = today, To = last month, Apply. | Form refuses (wrong dates message); list not changed. | P3 | negative | |
| HRD-17 | Export | Hina, then Eva | 1. Hina: click **Export**. 2. Open the file. 3. Eva: look for Export. | Hina downloads a file with columns incl. status, resolution, rating, Private Yes/No. Eva has no Export button (and `/api/export/hr-requests` refuses her). | P2 | positive / permission | |
| HRD-18 | Attachment download permissions | Hina, Eva, Omar | Click the attachment on Eva's request as each. | Hina and Eva can open the PDF. Omar cannot (link gives not found / forbidden). | P1 | security | |

## 3. HR Desk: onboarding checklist (`/<org>/hr-desk/onboarding`)

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| ONB-01 | HR adds a new joiner | Hina | 1. **HR Desk > Onboarding**. 2. Click **Add new joiner**, Employee: `Ravi`, save. | Ravi's row with Progress 0%. Ravi gets "Your onboarding checklist is ready: 14 items to complete". Mona gets "Ravi … is joining your team" mentioning the introductory call and first-week goals. | P1 | positive | |
| ONB-02 | Same person twice | Hina | **Add new joiner** again for Ravi. | "Ravi … already has an onboarding checklist". | P2 | negative | |
| ONB-03 | Person who has left | Hina | Mark Omar as Separated (Employees), then **Add new joiner** for Omar. | Omar is not offered, or "… has left the company". | P3 | negative | |
| ONB-04 | New joiner ticks own items | Ravi | 1. **HR Desk > Onboarding**, open own checklist. 2. Tick *Profile updated in HRMS*, *Laptop issued & IT set-up completed*, *HIPAA training completed*. 3. Comment `Laptop received Monday`. **Save**. | Saved; progress shows 3/14 = 21%; Modified by Ravi with time. | P1 | positive | |
| ONB-05 | Manager can tick only their two items | Mona | Open Ravi's checklist. | Only *Introductory call with manager done* and *First-week goals discussed with manager* are tickable; other items are read-only ("HR or the new joiner"). Tick both, Save: saved. | P1 | permission | |
| ONB-06 | Outsider cannot see / tick | Omar | **HR Desk > Onboarding**, try `?open=<Ravi's checklist id>`. | Ravi's checklist not visible to Omar. | P1 | security | |
| ONB-07 | Tick all → 100% | Hina | Open Ravi's checklist, **Tick all**, Save. | Progress 100% only when every item is ticked (never shows 100% with one item open). **Clear all** then Save goes back to 0%. | P2 | positive / edge | |
| ONB-08 | Two people edit at once | Ravi and Hina (two windows) | Both open the form; Ravi saves a tick; Hina then saves another change without reload. | Hina: "Someone changed this checklist a moment ago. Close the form, reload the page and edit it again." | P2 | edge | |
| ONB-09 | Remove checklist | Hina, then Mona | Hina: **Remove checklist** on Ravi's row and confirm. Mona: look for a remove button. | Row gone for everybody. Mona has no remove button. | P2 | positive / permission | |
| ONB-10 | Export and filters | Hina | Filter Progress / Modified time / Employee; click Export. | Filtered list; export file contains the same rows with each item as a column. | P3 | positive | |

## 4. HR Desk: exit clearance (`/<org>/hr-desk/clearance`)

Set-up: as Hina open **HR Desk > Clearance**, in **How clearance works** use **Add a person** for IT = Omar, Admin = Hari, Finance = Hari, then **Save**.

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| CLR-01 | Choose signers | Hina | Do the set-up above. | Saved; Omar gets "You now sign off for IT"; Hari gets the same for Admin and Finance. Non-HR users do not see the edit controls. | P1 | positive / permission | |
| CLR-02 | Start a clearance | Hina | **Start clearance**: Employee leaving `Eva`, Relieving date = today + 20 days, save. | Eva's row with 0 of 5 sign-offs, "Pending with: Manager". Eva gets "Your exit clearance has started". Mona (manager) is told. | P1 | positive | |
| CLR-03 | Invalid relieving dates | Hina | Start a clearance for Ravi with (a) a date before his joining date, (b) a date 2 years ahead. Then start one again for Eva. | (a) "The relieving date is before the joining date"; (b) "must be within a year of today"; (c) "The clearance of Eva … was already started". | P2 | negative | |
| CLR-04 | Order of sign-offs is enforced | Omar (IT) | Open Eva's clearance, IT step: set all items **Done**, click **Sign off**. | "Manager handover has to be signed off first". | P1 | negative | |
| CLR-05 | Manager signs, pending items block | Mona | Open Eva's clearance, Manager step. 1. Leave "Client contacts handed over" **Pending**, click **Sign off**. 2. Set it to **Not applicable**, others **Done**, **Sign off**. | 1: "1 item is still pending. Choose Done or Not applicable." 2: signed; Done items get today's date; next step "IT" becomes pending; Omar is told. | P1 | positive / negative | |
| CLR-06 | Future date / duplicate / extra items | Omar | IT step: set Laptop Done with tomorrow's date, Save. Add item `Laptop` again, Save. Add item `Docking station` (Done), Save, then Sign off. | "cannot be in the future"; "\"Laptop\" is on the list twice"; the extra item is saved and sign-off works. | P2 | negative / positive | |
| CLR-07 | Nobody clears themselves | Eva | Open own clearance. | Eva can see progress but has no Save / Sign off on any step. | P1 | security | |
| CLR-08 | Signer only for their own team | Omar | Open Eva's clearance after IT is signed; try Admin and HR steps. | Read-only; any attempt gives "Only Admin or HR can do this" / "Only HR can do this". | P1 | permission | |
| CLR-09 | HR acts for an absent signer, reopen | Hina | Sign Admin and Finance as Hina. Then **Reopen** Finance. | Both saved by Hina. Reopen sets Finance back to pending, HR step not available until Finance signed again. | P2 | positive | |
| CLR-10 | Completion | Hari / Hina | Sign Finance (Hari) and HR (Hina). | 5/5; HR users get "Clearance complete", Eva gets "Your exit clearance is complete". Row no longer counts as pending. | P1 | positive | |
| CLR-11 | Change relieving date, overdue | Hina | Start a clearance for Ravi, **Change** relieving date to yesterday, **Save date**. | Ravi told "Your relieving date was changed"; row shows overdue ("1 day ago"). Saving the same date again: "Nothing was changed". | P2 | positive / edge | |
| CLR-12 | Remove clearance / export | Hina | **Remove clearance** on Ravi (confirm). Export the list. | Ravi's clearance gone; export lists remaining clearances with each step's status. | P3 | positive | |

## 5. Leave: new fields and half days (`/<org>/leave`)

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| LV-01 | Fields change by leave type | Eva | **Sidebar > Leave**, open the apply form. Pick in turn Casual, Sick, Earned, Bereavement, Maternity. | Casual: Reason required + "Who covers your work". Earned: cover + "Phone while you are away". Bereavement: "Relation to you" list, full days only. Maternity: "Expected due date", certificate required, full days only. "Good to know" text changes each time. Summary shows **Approver: Mona**, Balance now / Balance after. | P1 | positive | |
| LV-02 | Half day leave | Eva | Casual Leave, From = To = next Tuesday, Part of the first day **First half**, Reason `Bank work`, Submit. | Request for **0.5** day, "first half" shown in Recent requests; Mona notified; Pending balance +0.5. | P1 | positive | |
| LV-03 | Other half of the same day | Eva | Apply Casual for the same Tuesday, **Second half**. Then try again with **Full day**. | Second half accepted (0.5). Full day refused: "You already have leave on some of these dates". | P1 | positive / negative | |
| LV-04 | Wrong halves on multi-day leave | Eva | Casual, Wed to Fri: first day **First half**. Then first day Full, last day **Second half**. | "…can start in the second half only…" and "…can end after the first half only…". | P2 | negative | |
| LV-05 | Full-day-only types | Eva | Bereavement leave with a half selected. | Half options not offered, or "Bereavement leave is taken in full days only". | P2 | negative | |
| LV-06 | Required fields per type | Eva | Casual with reason `ok` (2 chars); Bereavement without relation; Earned with phone `abc`. | "Write the reason for casual leave"; "Enter the relation to you"; "Enter the phone number with digits only…". | P2 | negative | |
| LV-07 | Sick leave certificate later | Eva | Sick Leave 2 days without a certificate, Submit. Then in My requests add the small PDF within 3 working days. | Saved with "certificate needed by <date>"; uploading the PDF later attaches it. A file > 5 MB or a `.docx` is refused. | P2 | positive / negative | |
| LV-08 | Save as draft | Eva | Fill a Casual form, **Save as draft**, leave the page, come back. | Form refilled from the draft; after a real submit the draft is gone. | P3 | positive | |
| LV-09 | Team view shows details | Mona | **Leave > Team requests**. | Eva's requests show half-day notes, cover person, relation etc. Approve one: Eva's balance moves from Pending to Used (0.5). | P1 | positive | |
| LV-10 | Attendance not alerted for half-day leave | Eva / Mona | Eva on approved first-half leave today; don't check in. Wait until 1 h after shift start, open Home as Mona. | No "no check-in" alert for Eva (half day of leave never alerts). | P3 | edge | |
| LV-11 | Many people apply at the same moment | Eva, Ravi, Omar, Mona, Hari (5 windows) | Prepare a valid Casual request in every window for different future dates; click **Submit** in all windows within ~1 second. Repeat 2–3 times. | All requests are saved. **KNOWN BUG #3**: some may fail with "Another update was happening at the same moment. Please try again." (also for Work from home requests). Record how many failed. | P2 | edge / concurrency | |

## 6. Super Admin approval routing

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| SA-01 | Super Admin without a manager: approved at once | SA-Top | Apply Casual Leave 1 day. Then **Work from home** 1 day. Then submit yesterday's timesheet. | Each is **approved straight away** ("approved: you have no approver"); summary shows Approver "Not needed"; nobody gets a notice. | P1 | positive | |
| SA-02 | Super Admin with a manager: only that manager | SA-Under, Hina, SA-Top, Mona | 1. SA-Under applies Casual 1 day. 2. Hina opens **People > Approvals** / Leave team requests and tries **Approve**. 3. SA-Top tries. 4. Mona approves. | Only Mona is notified. Hina and SA-Top: "This request is not waiting for you" (or no button). Mona's approve works. | P1 | permission | |
| SA-03 | Manager on leave today | SA-Under, Mona | Mona has approved leave today; SA-Under applies leave. | Request still goes to Mona (not to HR, not higher up). | P2 | edge | |
| SA-04 | Normal employees unchanged | Eva, Hina | Eva applies leave; Hina approves it. | HR can still approve employees' requests. | P1 | regression | |
| SA-05 | Manager deactivated while request is pending | SA-Under, Hina, Mona | 1. SA-Under applies Casual 1 day (Pending with Mona). 2. Hina: **Employees > Mona >** set status **Separated** / turn sign-in off. 3. Hina, Hari and SA-Top each open Approvals and try to approve/reject SA-Under's request. | Expected: somebody (HR) can still approve or reject it. **KNOWN BUG #1**: nobody can; every user gets "This request is not waiting for you", the request stays Pending forever. Same for WFH, comp off and timesheets. | P1 | edge | |
| SA-06 | Overdue reminder for that stuck request | Hina | Continue SA-05; wait more than the reminder days (Settings > approval reminder days, set to 1 to speed up), then open Home / Approvals. | Expected: someone gets "Requests waiting for you". **KNOWN BUG #1**: no reminder is sent to anyone. | P2 | edge | |
| SA-07 | Promoted to Super Admin with a pending request | Omar, Hina | 1. Omar (no manager) applies leave (goes to HR). 2. Before HR acts, SA-Top changes Omar's role to Super Admin. 3. Hina tries to approve. | Expected: can be approved. **KNOWN BUG #1**: "This request is not waiting for you". | P3 | edge | |

## 7. Timesheets: projects, time logs, multi-project timer (`/<org>/timesheets`)

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| PRJ-01 | Manager adds a project directly | Mona | **Timesheets > Projects** tab. Add `Apollo Portal`, Client `Acme`, save. | "Project added. Everybody can log time on it now." Listed as approved, added by Mona. | P1 | positive / permission | |
| PRJ-02 | Duplicate project name | Mona | Add `apollo portal` (lower case). | "There is already a project with this name". | P2 | negative | |
| PRJ-03 | Employee asks for a project | Eva | **Timesheets > Projects**, ask for `Billing Revamp`, "Why do you need it?" `New client work`, send. | "Request sent to Mona. You can log time on it now…". Listed under **My requests** as not approved yet. Mona gets "New project to approve". Ravi does not see Billing Revamp in his project list. | P1 | positive / permission | |
| PRJ-04 | Log time on an unapproved project | Eva | **Time logs**, log 1 hour on `Billing Revamp`. Open **Timesheet** tab. | Entry is saved and marked **Project not approved yet**. | P2 | positive | |
| PRJ-05 | Withdraw request with time logged | Eva | **Projects > My requests > Withdraw** on Billing Revamp. | "You logged time on Billing Revamp. Delete or change those entries first…". After deleting the entry, Withdraw works. | P2 | negative | |
| PRJ-06 | Manager approves / rejects | Mona | **Projects** (or the link in Timesheets approvals "Approve or reject it in Projects"). Reject one request with reason `ab`; then with `Duplicate of Apollo`. Approve another. | Reason < 3 chars: "Please give a reason (at least 3 characters)". Rejection saved; Eva notified "Project not approved. Reason: …". Approved project appears in everyone's list; Eva notified "Project approved". | P1 | positive / negative | |
| PRJ-07 | Wrong person decides | Ravi, Eva, Hina | Ravi and Eva try to approve Eva's request (Eva: own). Hina approves. | Ravi: not offered / "This request is not waiting for you". Eva: "You cannot decide your own request". Hina (HR backup): works. | P1 | permission | |
| PRJ-08 | Close a project | Mona, Eva | Mona closes Apollo Portal. Eva tries to log time on it. Eva tries to close a project. | Closed project no longer offered for new time (old hours stay). Eva has no close option / "Only managers and HR can close projects". | P2 | permission | |
| PRJ-09 | Typed project not in the list | Eva | In **Timesheet**, add an entry and type project `Random XYZ` not in the list, save. | "Random XYZ is not in the project list. Choose a project from the list, or ask for a new one in Projects." | P2 | negative | |
| TL-01 | Timer on several projects, time split | Eva | **Time logs**, "What are you working on?" `Sprint work`, pick **Apollo Portal** and one more approved project (e.g. `Internal`), start timer. Wait ~10 minutes, **Stop timer**. | While running, the entry shows both projects. On stop: two entries, minutes split evenly (odd minute goes to the first), back-to-back start times, total = elapsed time. | P1 | positive | |
| TL-02 | Same project twice | Eva | Start a timer choosing the same project twice (if the picker allows). | "Each project can be chosen once". | P3 | negative | |
| TL-03 | Start a second timer | Eva | With a timer running, start another one. | The first is stopped and saved; the new one starts ("Timer started. …"). Starting in two tabs at the same instant: "A timer was just started in another tab. Reload the page." | P2 | edge | |
| TL-04 | Log hours for several projects at once | Eva | **Time logs > Log time** for today: Apollo 2 h, Internal 1.5 h, **Add**. Then for tomorrow. Then add 22 h more today. | Both saved together. Tomorrow: "You cannot log time for a day that has not come yet". Over 24 h: "A day cannot have more than 24 hours". | P2 | positive / negative | |
| TL-05 | Submit the day and approve | Eva, Mona | Eva: **Timesheet**, **Submit for approval** (Approver shows Mona). Mona: approvals switch > **Waiting for you** > **Approve**. | Eva's day locked after submit; Mona approves; status approved. | P1 | regression | |

## 8. Employees: reporting manager dropdown

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| EMP-01 | Pick manager from a list | Hina | **Employees > Add employee**. Open **Reporting manager**. | Dropdown with **No manager** first, then every non-separated employee as "First Last (#code), Designation" A–Z. Free-text email field is gone. | P1 | positive | |
| EMP-02 | Save with a manager | Hina | Add `Test Joiner`, Reporting manager = Mona, save. Open the new profile. | Reporting manager is Mona; Mona sees the person under her team. | P1 | positive | |
| EMP-03 | Separated people not offered | Hina | Mark someone Separated, open Add employee again. | That person is not in the Reporting manager list. | P2 | negative | |
| EMP-04 | Non-admin | Eva | Go to **Employees**. | No Add employee form (and no manager list loaded). | P2 | permission | |

## 9. Attendance: missed check-in / check-out alerts

Tip: alerts run every 15 min (cron) and when Home loads (at most every 10 min per workspace). Shift used: 9:30 AM–6:30 PM. Eva and Ravi must have checked in at least once in the last 30 days. Mail goes to the manager's email (or to the MAIL_DIR folder in local testing).

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| ATT-01 | No check-in alert | Eva (do nothing), Mona | Eva does not check in on a working day. After 10:30 AM, Mona opens Home. | Mona: bell notice "Eva …: no check-in" and **one** email "Attendance: Eva … did not check in". Eva: "You did not check in today". Before 10:30 nothing is sent. | P1 | positive | |
| ATT-02 | No check-out alert | Ravi, Mona | Ravi checks in 9:40, never checks out. After 8:30 PM (or next morning), refresh Home. | Mona gets "…checked in at 9:40 AM but did not check out (shift ends 6:30 PM)". Ravi gets "You did not check out…". | P1 | positive | |
| ATT-03 | Only once | Mona | Refresh Home several times / wait for the next cron run. | No duplicate notices or emails for the same person, day and kind. | P1 | edge | |
| ATT-04 | No alert on weekend, holiday, leave | Eva, Mona | Eva on approved full-day leave; also check a Saturday and a holiday. | No alerts for those days. | P2 | negative | |
| ATT-05 | Grouped email for several people | Mona | Eva and Ravi both miss check-in. | One email "Attendance: 2 people on your team did not check in", listing both with "Open profile" links. | P2 | positive | |
| ATT-06 | No manager / manager inactive | Omar | Omar (no manager) misses check-in. | Omar gets his own notice; no manager email. | P3 | edge | |
| ATT-07 | Email service down, then back | Mona (with dev help) | Dev breaks mail (e.g. wrong MS Graph secret) and Eva misses check-in; open Home after 10:30. Dev restores mail; wait for next run / open Home again 15 min later. | Expected: Mona receives the email after mail is back. **KNOWN BUG #2**: the email never arrives (the in-app notice was shown once, email is never retried). | P2 | edge | |
| ATT-08 | Cron endpoint is protected | Tester with a REST client | `GET /api/cron/attendance-alerts` without header, with `Authorization: Bearer wrong`. | 401 both times. | P1 | security | |

## 10. IT & Assets: new devices

| ID | Title | Log in as | Steps | You should see | Pri | Type | Result |
|---|---|---|---|---|---|---|---|
| IT-01 | New device names in the list | Hina | **Sidebar > IT & Assets > Take home**, add an entry; open the **Asset** list. | Options: Laptop, Headphones, **Headset, Mouse, Keyboard, Monitor, UPS**, Other. Save one with **Monitor**: shown as Monitor. | P1 | positive | |
| IT-02 | Other with a custom name | Hina | Asset = Other, name `Dell Docking Station`. Edit it again later. | Saved with that name; editing opens with "Other" selected and the name filled in. | P2 | edge | |
| IT-03 | Headset counted with headphones | Hina | Add a Headset; check the figures at the top. | Headphones figure includes headsets. | P3 | positive | |
| IT-04 | Security hygiene list | Hina | **IT & Assets > Security hygiene**, a day with two reviews. | Every result of that day is listed (not only the latest review) with date and who ran it; figures count each person once. | P3 | regression | |

---

### Summary

| Area | Cases |
|---|---|
| 1. Menu & top bar | 5 |
| 2. HR Desk requests | 18 |
| 3. Onboarding | 10 |
| 4. Clearance | 12 |
| 5. Leave fields & half days | 11 |
| 6. Super Admin routing | 7 |
| 7. Projects / time logs | 14 |
| 8. Reporting manager | 4 |
| 9. Attendance alerts | 8 |
| 10. IT assets | 4 |
| **Total** | **93** |

Known bugs covered: **#1** SA-05, SA-06, SA-07 · **#2** ATT-07 · **#3** LV-11.
