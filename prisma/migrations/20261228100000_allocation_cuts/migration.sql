-- An allocation ended early by a later one remembers its old end date, so removing the later one gives it back.
ALTER TABLE "allocations" ADD COLUMN "cutById" TEXT;
ALTER TABLE "allocations" ADD COLUMN "endBeforeCut" DATE;
ALTER TABLE "allocations" ADD COLUMN "splitById" TEXT;
