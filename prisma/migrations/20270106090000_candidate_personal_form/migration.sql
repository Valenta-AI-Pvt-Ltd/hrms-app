-- A per-candidate copy of an onboarding form template. Set when HR adds a field for just one candidate
-- (clone-on-edit). Hidden from the shared template list and never used as a default.
ALTER TABLE "form_templates" ADD COLUMN "joinerId" TEXT;

CREATE UNIQUE INDEX "form_templates_joinerId_key" ON "form_templates"("joinerId");

ALTER TABLE "form_templates"
  ADD CONSTRAINT "form_templates_joinerId_fkey"
  FOREIGN KEY ("joinerId") REFERENCES "joiners"("id") ON DELETE CASCADE ON UPDATE CASCADE;
