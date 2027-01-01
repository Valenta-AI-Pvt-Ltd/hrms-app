-- Arrears and final settlement

ALTER TABLE "final_settlements" ADD COLUMN "entered" JSONB NOT NULL DEFAULT '{}';
-- One settlement for each run of the type SETTLEMENT
CREATE UNIQUE INDEX "final_settlements_one_run" ON "final_settlements"("runId") WHERE "runId" IS NOT NULL;

-- The same row is in lib/payroll/rule-data.ts, and a test compares them.
INSERT INTO "statutory_rules" ("id", "code", "state", "effectiveFrom", "effectiveTo", "value", "sourceName", "sourceUrl", "readOn", "official") VALUES
  ('GRATUITY:2025-11-21', 'GRATUITY', NULL, '2025-11-21', NULL, '{"daysPerYear":"15","monthDays":"26","minYears":5,"fixedTermYears":1,"roundUpMonths":6,"limit":"2000000"}',
   'Private website on the labour codes. Part years: as in the earlier law, not checked', 'https://caakhilesh.in/blog/new-labour-codes-salary-gratuity-leave-overtime-what-changed/', '2026-12-31', false);
