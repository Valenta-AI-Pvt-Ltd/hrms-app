-- Several roles at one company. See lib/work-roles.ts.
ALTER TABLE "employee_work_experience" ADD COLUMN "roles" JSONB;
ALTER TABLE "joiner_experience" ADD COLUMN "roles" JSONB;

-- Every entry made before this becomes one role, so the forms show it as a role and nothing is lost.
-- The profile's description moves into that role; with roles, the company keeps none of its own.
UPDATE "employee_work_experience"
SET "roles" = jsonb_build_array(jsonb_build_object(
      'jobTitle', NULLIF(btrim("jobTitle"), ''),
      'fromDate', to_char("fromDate", 'YYYY-MM-DD'),
      'toDate', to_char("toDate", 'YYYY-MM-DD'),
      'description', NULLIF(btrim("description"), '')
    )),
    "description" = NULL
WHERE "roles" IS NULL
  AND NULLIF(btrim("jobTitle"), '') IS NOT NULL;

-- On the candidate form a role needs a job title too; "current" means it has no end yet.
UPDATE "joiner_experience"
SET "roles" = jsonb_build_array(jsonb_build_object(
      'jobTitle', NULLIF(btrim("jobTitle"), ''),
      'fromDate', NULLIF(btrim("fromDate"), ''),
      'toDate', CASE WHEN "current" = 'current' THEN NULL ELSE NULLIF(btrim("toDate"), '') END,
      'description', NULLIF(btrim("description"), '')
    ))
WHERE "roles" IS NULL
  AND NULLIF(btrim("jobTitle"), '') IS NOT NULL;
