# PR #54 "General": manual click-through test script

Follow these steps in the browser, as a person would. Do each case in order within a section, because later cases use the data that earlier cases create.

## 0. Setup (do once)

**App URL:** `http://localhost:3000/<org>`. Replace `<org>` with your organisation slug.

**Test accounts.** Create them in Employees / Settings before you start:

| Key | Role | Notes |
|---|---|---|
| SA | Super Admin | |
| HR | HR Admin | |
| HRM | HR Manager | |
| MGR | Manager | "Boss Test" |
| ASHA | Employee | Reports to MGR. Join date 01-Jan-2024. Status Active. |
| RAVI | Employee | No manager. Join date 01-Jan-2024. Status Active. |
| NEHA | Employee | Reports to MGR. Status **Notice period**. |

**Before you start:**
- Open a second browser, or a private window, so you can stay logged in as two people at once.
- Keep **HR Desk › Clearance** open in one tab and **Notifications** (the bell) in another, so you can check side effects.
- In the expected results, "Today" means today's date in the organisation's time zone.

**Priority:** P1 = must pass before merge, P2 = should pass, P3 = nice to have.

**KNOWN BUG #n:** the case is expected to FAIL on the current code. Log the actual result you see.

---

## 1. Navigation, sidebar and topbar (5 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| NAV-01 | Sidebar entry for every role | SA, HR, HRM, MGR, ASHA (one by one) | 1. Log in. 2. Look at the left sidebar under **Operations**. | **General** (building icon) is shown between **HR Desk** and **IT & Assets** for all five roles. | P1 | permission |
| NAV-02 | Opening General | HR | Click **General**. | The URL is `/<org>/general`. The page title is "Allocation logs" with "General" above it. Two tabs are shown, **Allocation logs** and **Exit interviews**, each with a number. | P1 | positive |
| NAV-03 | Tab switch and breadcrumb | HR | 1. Click the **Exit interviews** tab. 2. Look at the topbar breadcrumb. | The URL is `/<org>/general/exit-interviews`. The breadcrumb reads "General › Exit interviews". The active tab is dark. | P2 | positive |
| NAV-04 | Tab counts | ASHA | Open **General**. | The tab numbers count only what Asha can see: her own allocations and exit interviews, plus her own drafts. They are not the totals for the whole company. | P2 | permission |
| NAV-05 | Logged out | (none) | Log out, then paste `/<org>/general` into the address bar. | You are sent to the login page. No data is shown. | P1 | security |

## 2. Person card (2 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| PC-01 | Card in the allocation form | HR | **General** › **+ Add allocation** › pick ASHA in **Employee**. | A card under the box shows Asha's department, manager "Boss Test", join date "01 Jan 2024", and her service line from the profile. | P2 | positive |
| PC-02 | Card changes with the person | HR | In the same form, switch **Employee** to RAVI. | The card updates to Ravi. The manager shows as empty or "—". | P3 | edge |

## 3. Allocation logs: add, edit, draft and overlaps (14 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| AL-01 | Add an ongoing allocation | HR | 1. **+ Add allocation**. 2. Employee = ASHA, Status = **Allocated – Full time**, Service region = **AU**, Service line = **Digital Transformation**, Location = blank, Start date = 01-Jan-2025, End date = blank. 3. Click Save. | The message reads "Allocation saved". A row is added: End = "Ongoing", Duration ≈ "1 yr 11 mos". The **Allocated full time** figure goes up by 1. ASHA gets the notification "Your allocation was updated". | P1 | positive |
| AL-02 | Required fields | HR | Open **+ Add allocation**. Leave Status and Start date empty, then click Save. | The browser blocks the save and highlights the required fields. Nothing is saved. | P2 | negative |
| AL-03 | End date before start date | HR | Add an allocation for RAVI: Start = 01-Jul-2026, End = 30-Jun-2026. | Error: "The end date cannot be before the start date". | P2 | negative |
| AL-04 | Start date before joining | HR | Add an allocation for RAVI with Start = 01-Jan-2023. | Error: "ravi Test joined on 01 Jan 2024. The start date cannot be before that." | P2 | negative |
| AL-05 | New allocation ends the previous one | HR | Add an allocation for ASHA: Start = 01-Jun-2026, Service line = **Operations**, End = blank. | The message reads "...The one before now ends on 31 May 2026, so they do not overlap." The AL-01 row now has End = 31 May 2026. | P1 | positive |
| AL-06 | Overlap with a later allocation is refused | HR | Add an allocation for ASHA with Start = 01-Mar-2026. | Error: "asha Test already has an allocation from 01 Jun 2026. Change that one, or start this one after it." | P1 | negative |
| AL-07 | Remove restores the previous end date | HR | 1. In the row from AL-05, click the bin icon. 2. Confirm the dialog. 3. Look at the AL-01 row. | The AL-01 row is Ongoing again, and Asha counts as Full time today. **KNOWN BUG #5:** the row still ends on 31 May 2026, and Asha shows on the bench. | P1 | edge |
| AL-08 | Short allocation inside a long one | HR | 1. Add an allocation for RAVI: Start = 01-Jan-2025, End = 31-Dec-2027. 2. Add another for RAVI: Start = 01-Mar-2026, End = 31-Mar-2026, Status = Part time. | Ravi is covered from 01-Apr-2026 to 31-Dec-2027, either by a remainder row or by the long row keeping that part. **KNOWN BUG #6:** the long row is cut to 28 Feb 2026 and the time after March is lost, so Ravi becomes bench from 01-Apr-2026. | P1 | edge |
| AL-09 | Save a draft | HR | Add an allocation for RAVI with Start = 01-Feb-2027, then click **Save draft**. | Message: "Draft saved. It is not counted until you save it as an allocation." The row shows a **Draft** tag. The figures do not change. No other row is shortened. | P1 | positive |
| AL-10 | Draft is hidden from other people | MGR, then RAVI | Open **General** with "All data" or your default view. | MGR and RAVI do not see the HR draft from AL-09. | P2 | permission |
| AL-11 | Turn a draft into an allocation | HR | 1. Click **Edit** on the draft. 2. Click Save, not Save draft. | The Draft tag is gone. The overlap rules from AL-05 and AL-06 now apply to it. | P2 | positive |
| AL-12 | Change the employee on an existing row | HR | Click **Edit** on an Asha row. | The Employee box is fixed. The allocation stays with Asha after you save. | P3 | edge |
| AL-13 | Submit & add another | HR | 1. Fill in the form for RAVI. 2. Click **Submit & add another**. | The row is saved. The form stays open and empty, ready for the next person, and the region and line boxes go back to their lists. | P3 | positive |
| AL-14 | Ending soon figure | HR | Add an allocation that ends Today + 10 days. | The **Ending in 30 days** figure goes up and is highlighted. | P3 | positive |

## 4. Allocation logs: bench, filters and export (7 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| AB-01 | People with no allocation count as bench | HR | Open **General**. Use no filters and "All data". | **Unallocated / bench** = (people with an allocation marked bench today) + (active people with no current allocation). Check the number against the people list. | P1 | positive |
| AB-02 | Bench count with a filter on | HR | Open the filter panel and set Status = **Allocated – Full time**. | The bench figure counts only rows in view. People without an allocation are no longer added. | P2 | edge |
| AB-03 | Every column can be filtered | HR | Use each filter one at a time: Status, Start date from/to, End date from/to, Current/Ended, Service region (pick 2), Service line, Location, Employee, Manager, Department. | The rows match each filter. The filter count badge equals the number of filters you used (a From/To pair counts as one). The URL keeps the filters after you reload. | P2 | positive |
| AB-04 | Invalid values in the URL | HR | Open `/<org>/general?status=boss&page=-3&size=7&current=soon`. | The page loads with the usual choices and no error. | P3 | security |
| AB-05 | Export matches what you see | HR | 1. Apply a filter. 2. Click **Export**. 3. Open the CSV. | The columns are: Employee, Employee ID, Status, Start date, End date, Duration, Service region, Service line, Location, Draft, Added. The rows are the same as the filtered list, in the same order. | P1 | positive |
| AB-06 | Export by an Employee | ASHA | Look for the **Export** button, then try `/api/export/allocations` directly. | Export follows the export roles: if the button is hidden, the direct URL is refused. If export is allowed, the CSV holds only Asha's own rows. | P1 | security |
| AB-07 | Paging | HR | Set page size to 25 with more than 25 rows, then go to page 2. | Page 2 shows the next rows. The figures stay the same for every page. | P3 | positive |

## 5. Service line, region and location "Other" (5 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| OT-01 | Type a new service line | HR | 1. Add an allocation. 2. Service line = **Other (type a new one)**. 3. Type `Cloud Ops`. 4. Save. 5. Open **+ Add allocation** again. | The row shows "Cloud Ops". The Service line list now offers "Cloud Ops". | P1 | positive |
| OT-02 | Type a new region, with a different case and a comma | HR | 1. Region = Other, type `singapore`, then save. 2. Next time, type `SINGAPORE`. 3. Then type `A, B`. | After step 1, "singapore" is in the list. Step 2 reuses the existing spelling, and the list has no duplicate. Step 3 gives the error "The service region cannot have a comma". | P1 | negative |
| OT-03 | Region longer than 40 characters | HR | Region = Other, type 41 characters. | The box stops at 40 characters, or the error "The service region can be up to 40 characters" is shown. | P2 | negative |
| OT-04 | Type a new location | HR | Location = Other, type `Client site - Sydney`, then save. | The location is saved, then offered in the form list and in the Location filter. | P2 | positive |
| OT-05 | Other left empty | HR | Choose Service line = Other, leave the text empty, then click Save. | The browser blocks the save, or the error "Choose the service line" is shown. | P2 | negative |

## 6. Exit interviews: draft, submit and edit (16 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| EX-01 | Employee sees only themselves | ASHA | **General** › **Exit interviews** › **+ Fill in my exit interview**. | The Employee box is locked to Asha. The blue note "Submitting starts the clearance" names Asha and her manager Boss Test. | P1 | permission |
| EX-02 | Employee saves a draft | ASHA | Separation date = Today + 20, Reason = **Better opportunity**, Would work here again = **Yes**, Liked most = "The team". Click **Save draft**. | Message: "Draft saved. Nothing starts until you submit it." No clearance appears in HR Desk › Clearance. MGR does not see the row. HR does see it. | P1 | positive |
| EX-03 | Employee submits the draft | ASHA | 1. Open the draft with **Edit**. 2. Click **Submit & start clearance**. | Message: "...The clearance of asha Test has started in HR Desk › Clearance, with relieving date <date>." The Clearance column reads "In progress". MGR and HR each get exactly one notification "Exit interview: asha Test". | P1 | positive |
| EX-04 | Employee cannot edit after submitting | ASHA | Look at the submitted row. | There is no Edit or Remove button. | P1 | permission |
| EX-05 | Manager can see but not edit | MGR | Open **Exit interviews**. | The row for Asha is visible, read only, with Clearance "In progress". The button reads "+ Fill in my exit interview" and is only for himself. | P1 | permission |
| EX-06 | HR edits answers on a submitted interview | HR | Edit Asha's row: Liked most = "Flexible hours", then **Save changes**. | Message: "Exit interview saved". No second clearance is created and no new notifications are sent. **Modified by / time** shows HR. | P1 | positive |
| EX-07 | HR changes the separation date | HR | Edit Asha's row: Separation date = Today + 45, then save. Open HR Desk › Clearance. | The relieving date of the clearance is Today + 45. **KNOWN BUG #2:** the clearance keeps the old date. | P1 | edge |
| EX-08 | Two people edit at once | HR in 2 tabs | 1. Open Edit on the same row in two tabs. 2. Save in tab A. 3. Save in tab B. | Tab B shows "Someone changed this exit interview a moment ago...". | P2 | edge |
| EX-09 | Reason Other needs text | HR | Add an interview for RAVI with Reason = **Other** and an empty text box, then click Submit. | A required text box "What is the other reason?" appears and blocks the submit. If you type only spaces: "Write the reason for leaving under Other". | P1 | negative |
| EX-10 | Reason Other text is shown | HR | Reason = Other, type `Starting my own business`, then save as a draft. | The list shows "Other: Starting my own business". Searching "own business" finds the row. | P2 | positive |
| EX-11 | Switching from Other clears the text | HR | Edit the EX-10 draft: Reason = **Relocation**, then save. | The row shows "Relocation", and the Other text is gone. | P3 | edge |
| EX-12 | Clearance cannot start, interview kept | HR | Add an interview for RAVI with Separation = a date more than 1 year ago, then submit. | Message: "Exit interview submitted, but the clearance could not be started: ...". Clearance = "Not started". | P2 | edge |
| EX-13 | Editing the EX-12 row does not start a clearance again | HR | Edit the EX-12 row: change only Liked most, then save. | Message: "Exit interview saved". No new notifications. **KNOWN BUG #1:** it tries to start the clearance again, shows the "could not be started" message again, and notifies the manager again. Try the same on an imported row with a date within the year: a real clearance starts. | P1 | edge |
| EX-14 | One interview per stay | HR | Add another interview for ASHA. | Error: "asha Test already has an exit interview. Open it from the list to change it." | P2 | negative |
| EX-15 | Draft that HR saved for a person | HR, then ASHA | 1. Remove Asha's interview. 2. As HR, save a draft for ASHA. 3. Log in as ASHA › Exit interviews. 4. Try **+ Fill in my exit interview**. | Asha either sees HR's draft, or can create her own. **KNOWN BUG #3:** she sees nothing, and submitting gives "asha Test already has a draft exit interview". | P1 | edge |
| EX-16 | Employee who has not resigned | RAVI (status Active, not in notice period) | Fill in my exit interview › Submit. | The system refuses, or does not start a clearance, until the person has resigned or HR has approved. **KNOWN BUG #4 (security):** a real clearance starts, and the manager, IT, Admin, Finance and HR are asked to sign off. | P1 | security |

## 7. Exit interviews: figures, rehire, remove and export (8 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| EF-01 | Interviews pending | HR | NEHA is in Notice period and has no interview. Look at the figures. | **Interviews pending** = 1 and is highlighted. After NEHA submits her interview, it goes to 0. | P1 | positive |
| EF-02 | Rehired person | HR | 1. Set ASHA's join date to 01-Jan-2026 and her status to Notice period. 2. Make sure she has an old interview with separation 30-Jun-2025. | Pending counts Asha, because her old interview is from a previous stay. **KNOWN BUG #8:** pending does not count her. | P2 | edge |
| EF-03 | Rehired person and the clearance column | HR | Same as EF-02, then start a clearance for Asha in HR Desk. | The old 2025 interview still shows Clearance "Not started". **KNOWN BUG #8:** it shows "In progress", linked to the new clearance. | P2 | edge |
| EF-04 | Would rejoin and the other figures | HR | Make 3 submitted interviews with Yes, No and Maybe. | **Would rejoin** = 33%. **Exits this month** counts the separation dates in the current month. **Clearances open** = the number of submitted rows with Clearance "In progress". | P2 | positive |
| EF-05 | Remove your own draft | ASHA | On her own draft, click the bin icon and confirm. | The row is removed. Asha has no Remove button on a submitted row. | P2 | permission |
| EF-06 | HR removes a submitted interview | HR | Remove a submitted row. The confirm text says "A clearance that has started stays". | The row is gone. The clearance in HR Desk is still there. | P2 | positive |
| EF-07 | Export | HR | Filter Reason = Higher studies, then click **Export**. | The CSV has the columns Employee ... Modified time. The reason column shows "Other: <text>" for Other. The rows match the filtered list. | P1 | positive |
| EF-08 | Export by Employee or Manager | ASHA, MGR | Try **Export**, or the URL `/api/export/exit-interviews`. | Only the rows that person can see, with no one else's drafts, or the export is refused by role. | P1 | security |

## 8. CSV / Excel import (8 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| IM-01 | Import button only for HR | MGR, ASHA, HR | Look at the button bar on both tabs. | Only HR, HR Manager and Super Admin see **Import**. | P1 | permission |
| IM-02 | Allocations from the template | HR | 1. **Import** › **Download a template**. 2. Replace 2004 with ASHA's employee ID. 3. Upload the file as .csv. | Message: "1 allocation imported". The row appears. Its start date 01-Jan-2027 is read correctly. | P1 | positive |
| IM-03 | Wrong rows are skipped and reported | HR | Upload a CSV with these rows: an unknown employee, Status "Contract", an empty region, Start "31-Feb-2027", and one valid row. | Message: "1 allocation imported, 4 rows skipped". The list names each row number with its reason. | P1 | negative |
| IM-04 | Excel file | HR | Save the template as .xlsx, with dates in real date cells, then import it. | The import works and the dates are on the right calendar day (not one day off). | P2 | positive |
| IM-05 | Exit interviews from the template | HR | Import the exit template for RAVI. Add a second row with Reason = "Family business" and a third with "Other: Moving abroad". | 3 interviews are imported. Row 2 is "Other: Family business" and row 3 is "Other: Moving abroad". **No clearance is started.** Importing the same file again: "already has an exit interview with this separation date". | P1 | positive |
| IM-06 | Long column header | HR | Add an extra column to either template with the header `Comments from the delivery manager about this allocation` (more than 40 letters), then import. | The extra column is ignored and the rows import. **KNOWN BUG #7:** the whole file is refused with the message "Invalid key in record". | P1 | negative |
| IM-07 | More than 1000 rows, or a file over 5 MB | HR | Upload a CSV with 1001 rows, then a 6 MB file. | "The file has 1001 rows. Import up to 1000 at a time." / "That file is larger than 5 MB". Nothing is imported. | P2 | negative |
| IM-08 | Free-text reason that looks like a listed one | HR | Import an exit row with Reason = `Higher salary`, and one with `Otherwise happy, moved for family`. | Row 1 is read as "Other: Higher salary" and row 2 as "Other: Otherwise happy, moved for family". **NEW BUG (see notes):** row 1 becomes "Higher studies", and row 2 becomes "Other" with the words lost. | P2 | edge |

## 9. Permissions across roles (5 cases)

| ID | Title | Login as | Steps | Expected result | Pri | Type |
|---|---|---|---|---|---|---|
| PR-01 | Manager adds an allocation for their team | MGR | **+ Add allocation**. Open the Employee list. | Only ASHA and NEHA (his reportees) are listed. Saving for Asha works. | P1 | permission |
| PR-02 | Manager cannot reach people outside the team | MGR | In the "Showing" picker, "All data" is not offered. Try the URL `?showing=all`. | It falls back to "Reportees + my data". Ravi's rows are never shown. | P1 | security |
| PR-03 | Employee cannot add or edit | ASHA | Open General. | No **+ Add allocation**, Edit or Remove buttons. The empty-state text reads "Your manager or HR adds allocations here...". | P1 | permission |
| PR-04 | HR Manager and Super Admin act as HR | HRM, SA | Repeat AL-01, EX-06 and IM-02. | They behave the same as HR: "All data", Import and edit are all available. | P2 | permission |
| PR-05 | Another organisation | HR of org B | Open `/<orgA>/general`. | Access is refused. No data from org A is shown. | P1 | security |

---

### Totals
Navigation 5, Person card 2, Allocations add/edit/draft 14, Bench/filters/export 7, Other free text 5, Exit interviews 16, Exit figures/remove/export 8, Import 8, Permissions 5. **Total: 70.**

**Cases expected to fail:**

| Known bug | Cases |
|---|---|
| #1 | EX-13 |
| #2 | EX-07 |
| #3 | EX-15 |
| #4 | EX-16 |
| #5 | AL-07 |
| #6 | AL-08 |
| #7 | IM-06 |
| #8 | EF-02, EF-03 |
| New bug | IM-08 |

### Notes for the tester
- **NEW BUG (IM-08):** `lib/general.ts` `reasonFrom` (around line 168) matches on the first word. Any import text starting with "higher", "better", "personal", "health" or "other" is forced into that reason. "Higher salary" becomes Higher studies. "Otherwise ..." becomes Other with the words dropped. This was checked by running the function.
- **Minor:** the server lets HR set `draft: true` again on a submitted interview. The form does not offer this, but a direct call does. The interview is then hidden from the manager while its clearance keeps running.
