-- An early build of 20270105090000_remove_optional_holidays dropped "holidays"."isOptional".
-- That migration now keeps the column, but databases that already ran the early build have lost it.
-- Put it back there; on every other database the column exists and this does nothing.
ALTER TABLE "holidays" ADD COLUMN IF NOT EXISTS "isOptional" BOOLEAN NOT NULL DEFAULT false;
