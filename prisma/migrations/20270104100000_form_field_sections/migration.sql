-- Group template fields under named sections on the candidate form. Null means ungrouped.
ALTER TABLE "form_fields" ADD COLUMN "section" TEXT;
