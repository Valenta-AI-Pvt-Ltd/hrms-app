-- Claims, loans and salary advances

ALTER TABLE "salary_components" ADD COLUMN "claimLimit" DECIMAL(14,2);
ALTER TABLE "salary_components" ADD CONSTRAINT "salary_components_claim_limit" CHECK ("claimLimit" IS NULL OR ("claimLimit" > 0 AND "kind" = 'REIMBURSEMENT'));
ALTER TABLE "reimbursement_claims" ADD COLUMN "billName" TEXT, ADD COLUMN "billType" TEXT;

-- A travel claim is paid by Finance or by payroll, never by both.
-- payroll_inputs is not visible outside payroll, so the claim itself says that payroll has it.
ALTER TABLE "travel_expenses" ADD COLUMN "payrollInputId" TEXT;
CREATE UNIQUE INDEX "travel_expenses_payrollInputId_key" ON "travel_expenses"("payrollInputId");
ALTER TABLE "travel_expenses" ADD CONSTRAINT "travel_expenses_in_payroll" CHECK ("payrollInputId" IS NULL OR "status" IN ('APPROVED', 'PAID'));
GRANT UPDATE ("payrollInputId", "status", "paidById", "paidAt", "updatedAt") ON "travel_expenses" TO payroll_app;

CREATE FUNCTION travel_expense_payroll_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'payroll_app' THEN
    -- Payroll touches only what it takes or has taken
    IF OLD."payrollInputId" IS NULL AND NEW."payrollInputId" IS NULL THEN RAISE EXCEPTION 'Payroll does not have this travel claim'; END IF;
    IF OLD."payrollInputId" IS NULL AND OLD."status" <> 'APPROVED' THEN RAISE EXCEPTION 'Payroll can take only an approved travel claim'; END IF;
    RETURN NEW;
  END IF;
  IF NEW."payrollInputId" IS DISTINCT FROM OLD."payrollInputId" OR (OLD."payrollInputId" IS NOT NULL AND
    (NEW."status", NEW."totalAmount", NEW."employeeId", NEW."orgId", NEW."paidAt") IS DISTINCT FROM (OLD."status", OLD."totalAmount", OLD."employeeId", OLD."orgId", OLD."paidAt"))
  THEN RAISE EXCEPTION 'Payroll pays this travel claim'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "travel_expenses_payroll_guard" BEFORE UPDATE ON "travel_expenses" FOR EACH ROW EXECUTE FUNCTION travel_expense_payroll_guard();

-- One request at a time. An open loan is checked by the app, because unlocking a month can open an old loan again
CREATE UNIQUE INDEX "employee_loans_one_request" ON "employee_loans"("employeeId", "kind") WHERE "status" = 'REQUESTED';
