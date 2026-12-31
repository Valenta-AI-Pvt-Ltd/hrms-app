-- Bank payments, returns and the journal

-- 1. Provident Fund, income tax and loans are lines of payroll, not components, but they need an account too.
--    An empty side is the account "salaries to pay". Nothing wrote to this table before.
ALTER TABLE "component_accounts" DROP COLUMN "componentId";
ALTER TABLE "component_accounts" ADD COLUMN "componentCode" TEXT NOT NULL;
ALTER TABLE "component_accounts" ALTER COLUMN "debitAccountId" DROP NOT NULL;
ALTER TABLE "component_accounts" ALTER COLUMN "creditAccountId" DROP NOT NULL;
ALTER TABLE "component_accounts" ADD CONSTRAINT "component_accounts_one_side" CHECK ("debitAccountId" IS NOT NULL OR "creditAccountId" IS NOT NULL);
CREATE UNIQUE INDEX "component_accounts_orgId_componentCode_key" ON "component_accounts"("orgId", "componentCode");

-- 2. One return of each kind for a period
CREATE UNIQUE INDEX "statutory_filings_orgId_kind_periodStart_key" ON "statutory_filings"("orgId", "kind", "periodStart");

-- 3. A result of the bank exists only for a released payment. The rest is as in the first payroll migration.
CREATE OR REPLACE FUNCTION payout_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "payout_batches"; p "payroll_run_employees";
BEGIN
  SELECT * INTO b FROM "payout_batches" WHERE "id" = COALESCE(NEW."batchId", OLD."batchId") FOR SHARE;
  IF TG_OP = 'UPDATE' AND (NEW."orgId", NEW."batchId", NEW."runEmployeeId", NEW."amount", NEW."accountLast4")
    IS DISTINCT FROM (OLD."orgId", OLD."batchId", OLD."runEmployeeId", OLD."amount", OLD."accountLast4")
  THEN RAISE EXCEPTION 'A payment cannot be changed'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW."status" <> OLD."status" AND (b."status" NOT IN ('RELEASED', 'COMPLETED') OR NEW."status" NOT IN ('PAID', 'FAILED')) THEN
      RAISE EXCEPTION 'A payment cannot go from % to % now', OLD."status", NEW."status";
    END IF;
    RETURN NEW;
  END IF;
  IF b."status" <> 'DRAFT' THEN RAISE EXCEPTION 'A released payment batch cannot be changed'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT * INTO p FROM "payroll_run_employees" WHERE "id" = NEW."runEmployeeId";
  IF p."runId" IS DISTINCT FROM b."runId" THEN RAISE EXCEPTION 'The person is not in this payroll run'; END IF;
  IF p."net" <> NEW."amount" THEN RAISE EXCEPTION 'The payment is not the net salary'; END IF;
  IF EXISTS (SELECT 1 FROM "salary_holds" WHERE "runEmployeeId" = NEW."runEmployeeId" AND "releasedAt" IS NULL) THEN RAISE EXCEPTION 'This salary is on hold'; END IF;
  RETURN NEW;
END $$;

-- 4. A payroll that was paid is open again for payment when the bank sends money back
CREATE OR REPLACE FUNCTION payroll_run_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" NOT IN ('DRAFT', 'CANCELLED') THEN RAISE EXCEPTION 'A payroll run in state % cannot be deleted', OLD."status"; END IF;
    RETURN OLD;
  END IF;
  IF NEW."orgId" <> OLD."orgId" OR NEW."periodId" <> OLD."periodId" OR NEW."type" <> OLD."type" THEN
    RAISE EXCEPTION 'A payroll run cannot move to another month';
  END IF;
  IF NEW."status" = OLD."status" THEN
    IF OLD."status" IN ('APPROVED', 'LOCKED', 'PAID') THEN RAISE EXCEPTION 'A payroll run in state % cannot be changed', OLD."status"; END IF;
    RETURN NEW;
  END IF;
  IF NOT (
    (OLD."status" = 'DRAFT' AND NEW."status" IN ('CALCULATING', 'CANCELLED')) OR
    (OLD."status" = 'CALCULATING' AND NEW."status" IN ('REVIEW', 'FAILED')) OR
    (OLD."status" = 'FAILED' AND NEW."status" IN ('CALCULATING', 'CANCELLED')) OR
    (OLD."status" = 'REVIEW' AND NEW."status" IN ('CALCULATING', 'SUBMITTED', 'CANCELLED')) OR
    (OLD."status" = 'SUBMITTED' AND NEW."status" IN ('REVIEW', 'APPROVED')) OR
    (OLD."status" = 'APPROVED' AND NEW."status" IN ('REVIEW', 'LOCKED')) OR
    (OLD."status" = 'LOCKED' AND NEW."status" IN ('REVIEW', 'PAID')) OR
    -- The bank sent a payment back after everybody was paid
    (OLD."status" = 'PAID' AND NEW."status" = 'LOCKED' AND EXISTS (
      SELECT 1 FROM "payout_items" i JOIN "payout_batches" b ON b."id" = i."batchId" WHERE b."runId" = OLD."id" AND i."status" = 'FAILED'))
  ) THEN RAISE EXCEPTION 'A payroll run cannot go from % to %', OLD."status", NEW."status"; END IF;
  -- The row lock of this update makes a new payout batch wait, see payout_batch_guard
  IF OLD."status" = 'LOCKED' AND NEW."status" = 'REVIEW'
    AND EXISTS (SELECT 1 FROM "payout_batches" b WHERE b."runId" = OLD."id" AND b."status" <> 'CANCELLED') THEN
    RAISE EXCEPTION 'A payroll run with a payment batch cannot be unlocked';
  END IF;
  RETURN NEW;
END $$;
