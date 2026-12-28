-- Which access-table row protects a file uploaded to an extra onboarding field: "PAY" (See previous payslips)
-- or "ID" (See ID documents). Existing fields get the stricter "PAY".
ALTER TABLE "form_fields" ADD COLUMN "fileAccess" TEXT NOT NULL DEFAULT 'PAY';
