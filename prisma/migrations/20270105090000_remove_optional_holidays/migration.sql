-- Optional holidays are removed. Any holiday that was "optional" simply becomes a normal
-- (non-working) holiday; no rows are deleted.
ALTER TABLE "holidays" DROP COLUMN "isOptional";
