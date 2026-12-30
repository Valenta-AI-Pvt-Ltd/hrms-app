# Bulk employees API

Add up to 500 employees in one call from another system. The rules are the same as the **Import employees** page, so a row the page accepts is accepted here, and the other way round.

## Keys

A Super Admin creates a key in **Settings > API keys**. The whole key is shown once; only a hash is stored.

- A key belongs to one workspace and can only add employees (`employees:write`).
- It stops working when it is revoked, or when the Super Admin who made it is deactivated or loses the Super Admin role.
- Keys cannot be made in a sandbox, and a sandbox copy refuses every key.
- Each key may make 60 calls an hour.

## Request

```
POST /api/v1/employees/bulk
Authorization: Bearer hrms_<prefix>_<secret>
Content-Type: application/json
```

```json
{
  "dryRun": true,
  "employees": [
    {
      "firstName": "Asha",
      "lastName": "Rao",
      "email": "asha.rao@example.com",
      "designation": "Analyst",
      "department": "Sales",
      "location": "Pune",
      "joinDate": "2027-01-05",
      "managerEmail": "ravi.shah@example.com",
      "employmentType": "Full time",
      "employeeCode": "EMP0412"
    }
  ]
}
```

| Field | Required | Notes |
|---|---|---|
| firstName, lastName | yes | at most 80 characters |
| email | yes | must not exist in the workspace yet; becomes the sign-in |
| designation | yes | |
| department, location | yes | created when they do not exist |
| joinDate | yes | `YYYY-MM-DD` or `DD-Mon-YYYY` |
| managerEmail | no | the manager's email or employee ID; may be another row of the same call |
| employmentType | no | Full time, Part time, Contract, Intern, Consultant |
| employeeCode | no | made as `EMP0001`, `EMP0002`… when empty |
| dateOfBirth, phone, gender, grade, employeeRole, companyName, workMode, workLocation, shiftTimings, serviceLine, serviceRegion, personalEmail, maritalStatus, aboutMe | no | same as the import sheet |

- `dryRun: true` checks every row and saves nothing. Use it first.
- Without `dryRun`, rows with problems are skipped and the others are saved together, in one transaction.
- The seat limit of the plan applies.
- The body can be at most 2 MB.

## Response

```json
{ "ok": true, "dryRun": false, "created": 41, "skipped": 1, "errors": [{ "index": 7, "message": "Email already exists in this workspace" }] }
```

`index` counts the rows of `employees` from 0. A dry run returns `valid` in place of `created`.

| Status | Code | Meaning |
|---|---|---|
| 200 | | done; see `errors` for skipped rows |
| 400 | invalid_json, invalid_body | the body is not JSON, or has no `employees`, or more than 500 rows |
| 401 | unauthorized | missing, wrong or revoked key |
| 409 | not_saved | the save failed; nothing from the call was saved |
| 413 | too_large | the body is over 2 MB |
| 415 | unsupported_media_type | the body is not sent as JSON |
| 429 | rate_limited | more than 60 calls in an hour with this key |

Every call that saves employees is written to the audit log under the Super Admin who made the key.
