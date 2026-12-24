-- Leave given in parts through the year instead of all on 1 January.
ALTER TABLE "leave_types"
  ADD COLUMN "accrual" TEXT NOT NULL DEFAULT 'YEARLY',
  ADD COLUMN "lapseEachPeriod" BOOLEAN NOT NULL DEFAULT false;

-- The company policy: annual leave every 6 months (half of the year's days on 1 January and half on
-- 1 July, the first half's unused days ending on 30 June), and sick leave a twelfth every month.
UPDATE "leave_types" SET "accrual" = 'HALF_YEARLY', "lapseEachPeriod" = true WHERE "code" = 'AL' AND "madeByApp" = false;
UPDATE "leave_types" SET "accrual" = 'MONTHLY' WHERE "code" = 'SL' AND "madeByApp" = false;
