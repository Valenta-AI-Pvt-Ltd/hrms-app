-- Payroll: 43 tables, a state for each location, and the rules that protect money. See docs/payroll.md.
-- CreateEnum
CREATE TYPE "SalaryComponentKind" AS ENUM ('EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION', 'REIMBURSEMENT');

-- CreateEnum
CREATE TYPE "WageClass" AS ENUM ('WAGE', 'EXCLUDED', 'OUTSIDE');

-- CreateEnum
CREATE TYPE "ComponentMethod" AS ENUM ('FIXED', 'PERCENT_OF_COMPONENT', 'PERCENT_OF_CTC', 'REMAINDER');

-- CreateEnum
CREATE TYPE "StructureVersionStatus" AS ENUM ('DRAFT', 'ACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "SalaryStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PfOption" AS ENUM ('UP_TO_CEILING', 'FULL_WAGES', 'NOT_COVERED');

-- CreateEnum
CREATE TYPE "PayDayBasis" AS ENUM ('CALENDAR_DAYS', 'FIXED_30', 'WORKING_DAYS');

-- CreateEnum
CREATE TYPE "PayrollPeriodStatus" AS ENUM ('OPEN', 'INPUTS_CLOSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "PayrollInputSource" AS ENUM ('MANUAL', 'IMPORT', 'OVERTIME', 'TRAVEL_EXPENSE', 'CLAIM', 'LOAN', 'ARREARS', 'SETTLEMENT');

-- CreateEnum
CREATE TYPE "PayrollInputStatus" AS ENUM ('ACTIVE', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PayrollRunType" AS ENUM ('REGULAR', 'OFF_CYCLE', 'SETTLEMENT');

-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'CALCULATING', 'FAILED', 'REVIEW', 'SUBMITTED', 'APPROVED', 'LOCKED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PayrollIssueLevel" AS ENUM ('BLOCKING', 'WARNING');

-- CreateEnum
CREATE TYPE "PayrollJobStatus" AS ENUM ('WAITING', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "TaxRegime" AS ENUM ('NEW', 'OLD');

-- CreateEnum
CREATE TYPE "DeclarationStatus" AS ENUM ('OPEN', 'SUBMITTED', 'CONSIDERED');

-- CreateEnum
CREATE TYPE "DeclarationItemStatus" AS ENUM ('DECLARED', 'PROOF_SENT', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TaxLedgerSource" AS ENUM ('RUN', 'IMPORT');

-- CreateEnum
CREATE TYPE "LoanKind" AS ENUM ('LOAN', 'ADVANCE');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('REQUESTED', 'ACTIVE', 'PAUSED', 'CLOSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'IN_PAYROLL', 'PAID', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ArrearStatus" AS ENUM ('DRAFT', 'IN_PAYROLL', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('DRAFT', 'IN_PAYROLL', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PayoutBatchStatus" AS ENUM ('DRAFT', 'RELEASED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PayoutItemStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "JournalStatus" AS ENUM ('DRAFT', 'READY', 'EXPORTED');

-- CreateEnum
CREATE TYPE "FilingStatus" AS ENUM ('DUE', 'FILED');

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "state" TEXT;

-- CreateTable
CREATE TABLE "payroll_settings" (
    "orgId" TEXT NOT NULL,
    "onePersonApproval" BOOLEAN NOT NULL DEFAULT false,
    "changeWarningPct" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "declarationOpens" DATE,
    "declarationCloses" DATE,
    "proofOpens" DATE,
    "proofCloses" DATE,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_settings_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "pay_groups" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cutoffDay" INTEGER NOT NULL DEFAULT 25,
    "payDay" INTEGER NOT NULL DEFAULT 1,
    "dayBasis" "PayDayBasis" NOT NULL DEFAULT 'CALENDAR_DAYS',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_payroll_profiles" (
    "employeeId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "payGroupId" TEXT NOT NULL,
    "pfOption" "PfOption" NOT NULL DEFAULT 'UP_TO_CEILING',
    "esiCovered" BOOLEAN NOT NULL DEFAULT false,
    "hasDisability" BOOLEAN NOT NULL DEFAULT false,
    "workState" TEXT,
    "payrollStopped" BOOLEAN NOT NULL DEFAULT false,
    "stopReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_payroll_profiles_pkey" PRIMARY KEY ("employeeId")
);

-- CreateTable
CREATE TABLE "salary_components" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SalaryComponentKind" NOT NULL,
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "wageClass" "WageClass" NOT NULL DEFAULT 'WAGE',
    "reducedByLop" BOOLEAN NOT NULL DEFAULT true,
    "onPayslip" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structures" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structure_versions" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "structureId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "status" "StructureVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_structure_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structure_lines" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "method" "ComponentMethod" NOT NULL,
    "value" DECIMAL(14,4),
    "basedOnCode" TEXT,
    "position" INTEGER NOT NULL,

    CONSTRAINT "salary_structure_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_assignments" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "ctcYear" DECIMAL(14,2) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "status" "SalaryStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "onePersonApproved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_assignment_lines" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "monthAmount" DECIMAL(14,2) NOT NULL,
    "overridden" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "salary_assignment_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statutory_rules" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "state" TEXT,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "value" JSONB NOT NULL,
    "sourceName" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "readOn" DATE NOT NULL,
    "official" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "statutory_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statutory_rule_checks" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "checkedBy" TEXT NOT NULL,
    "note" TEXT,
    "confirmedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "statutory_rule_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statutory_registrations" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT '',
    "sealed" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "statutory_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_periods" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "payGroupId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "cutoffDate" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "status" "PayrollPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_inputs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "amount" DECIMAL(14,2),
    "units" DECIMAL(9,2),
    "source" "PayrollInputSource" NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "status" "PayrollInputStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" TEXT,
    "cancelReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_inputs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "type" "PayrollRunType" NOT NULL DEFAULT 'REGULAR',
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "inputHash" TEXT,
    "preparedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "onePersonApproved" BOOLEAN NOT NULL DEFAULT false,
    "lockedById" TEXT,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_employees" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "inputCopy" JSONB NOT NULL,
    "daysInMonth" DECIMAL(5,2) NOT NULL,
    "paidDays" DECIMAL(5,2) NOT NULL,
    "unpaidDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "gross" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reimbursements" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "employerCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "resultHash" TEXT,
    "calculatedAt" TIMESTAMP(3),

    CONSTRAINT "payroll_run_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_lines" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runEmployeeId" TEXT NOT NULL,
    "componentCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SalaryComponentKind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "forMonth" DATE NOT NULL,
    "trace" JSONB NOT NULL,
    "ruleId" TEXT,
    "inputId" TEXT,
    "loanInstalmentId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "payroll_run_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_issues" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT,
    "level" "PayrollIssueLevel" NOT NULL,
    "code" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "acceptedById" TEXT,
    "acceptReason" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_run_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_events" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "fromStatus" "PayrollRunStatus",
    "toStatus" "PayrollRunStatus" NOT NULL,
    "revision" INTEGER NOT NULL,
    "byId" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_run_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_jobs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runId" TEXT,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "PayrollJobStatus" NOT NULL DEFAULT 'WAITING',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "error" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "payroll_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payslips" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runEmployeeId" TEXT NOT NULL,
    "fileUrl" TEXT,
    "fileHash" TEXT,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payslips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_ledgers" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "taxYear" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "source" "TaxLedgerSource" NOT NULL DEFAULT 'RUN',
    "runEmployeeId" TEXT,
    "taxableIncome" DECIMAL(14,2) NOT NULL,
    "taxDeducted" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_ledgers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_declarations" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "taxYear" TEXT NOT NULL,
    "regime" "TaxRegime" NOT NULL DEFAULT 'NEW',
    "status" "DeclarationStatus" NOT NULL DEFAULT 'OPEN',
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_declaration_items" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "declarationId" TEXT NOT NULL,
    "sectionCode" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "declared" DECIMAL(14,2) NOT NULL,
    "accepted" DECIMAL(14,2),
    "status" "DeclarationItemStatus" NOT NULL DEFAULT 'DECLARED',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_declaration_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_proofs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_proofs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "previous_employer_incomes" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "taxYear" TEXT NOT NULL,
    "employerName" TEXT NOT NULL,
    "taxableIncome" DECIMAL(14,2) NOT NULL,
    "taxDeducted" DECIMAL(14,2) NOT NULL,
    "professionalTax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "providentFund" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "previous_employer_incomes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reimbursement_claims" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "spentOn" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "approved" DECIMAL(14,2),
    "note" TEXT,
    "billUrl" TEXT,
    "status" "ClaimStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reimbursement_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_loans" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "LoanKind" NOT NULL DEFAULT 'LOAN',
    "principal" DECIMAL(14,2) NOT NULL,
    "interestRate" DECIMAL(9,6) NOT NULL DEFAULT 0,
    "instalmentNo" INTEGER NOT NULL,
    "startMonth" DATE,
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "LoanStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT,
    "requestedBy" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loan_instalments" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "dueMonth" DATE NOT NULL,
    "principal" DECIMAL(14,2) NOT NULL,
    "interest" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "recovered" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "loan_instalments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arrear_batches" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "fromMonth" DATE NOT NULL,
    "status" "ArrearStatus" NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "arrear_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arrear_lines" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "forMonth" DATE NOT NULL,
    "componentCode" TEXT NOT NULL,
    "oldAmount" DECIMAL(14,2) NOT NULL,
    "newAmount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "arrear_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "final_settlements" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "clearanceId" TEXT,
    "runId" TEXT,
    "lastDay" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "noticeDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "leaveDays" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "SettlementStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "final_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "final_settlement_lines" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SalaryComponentKind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "trace" JSONB NOT NULL DEFAULT '{}',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "final_settlement_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_bank_accounts" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sealed" TEXT NOT NULL,
    "accountLast4" TEXT NOT NULL,
    "fileFormat" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_batches" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "status" "PayoutBatchStatus" NOT NULL DEFAULT 'DRAFT',
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "fileHash" TEXT,
    "createdById" TEXT NOT NULL,
    "releasedById" TEXT,
    "releasedAt" TIMESTAMP(3),
    "onePersonApproved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payout_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_items" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "runEmployeeId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "accountLast4" TEXT NOT NULL,
    "status" "PayoutItemStatus" NOT NULL DEFAULT 'PENDING',
    "bankReference" TEXT,
    "failReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payout_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_holds" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runEmployeeId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "heldById" TEXT NOT NULL,
    "heldAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedById" TEXT,
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "salary_holds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_accounts" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "component_accounts" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "debitAccountId" TEXT NOT NULL,
    "creditAccountId" TEXT NOT NULL,
    "perDepartment" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "component_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_batches" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "status" "JournalStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "departmentId" TEXT,
    "text" TEXT NOT NULL,
    "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statutory_filings" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "registrationId" TEXT,
    "runId" TEXT,
    "kind" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "FilingStatus" NOT NULL DEFAULT 'DUE',
    "receiptNumber" TEXT,
    "filedOn" DATE,
    "filedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "statutory_filings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_exports" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "rowCount" INTEGER NOT NULL,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pay_groups_orgId_id_key" ON "pay_groups"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pay_groups_orgId_name_key" ON "pay_groups"("orgId", "name");

-- CreateIndex
CREATE INDEX "employee_payroll_profiles_orgId_payGroupId_idx" ON "employee_payroll_profiles"("orgId", "payGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_payroll_profiles_orgId_employeeId_key" ON "employee_payroll_profiles"("orgId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "salary_components_orgId_id_key" ON "salary_components"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_components_orgId_code_key" ON "salary_components"("orgId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_orgId_id_key" ON "salary_structures"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_orgId_name_key" ON "salary_structures"("orgId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structure_versions_orgId_id_key" ON "salary_structure_versions"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structure_versions_structureId_version_key" ON "salary_structure_versions"("structureId", "version");

-- CreateIndex
CREATE INDEX "salary_structure_lines_orgId_componentId_idx" ON "salary_structure_lines"("orgId", "componentId");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structure_lines_versionId_componentId_key" ON "salary_structure_lines"("versionId", "componentId");

-- CreateIndex
CREATE INDEX "salary_assignments_orgId_status_idx" ON "salary_assignments"("orgId", "status");

-- CreateIndex
CREATE INDEX "salary_assignments_employeeId_effectiveFrom_idx" ON "salary_assignments"("employeeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "salary_assignments_orgId_versionId_idx" ON "salary_assignments"("orgId", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "salary_assignments_orgId_id_key" ON "salary_assignments"("orgId", "id");

-- CreateIndex
CREATE INDEX "salary_assignment_lines_orgId_componentId_idx" ON "salary_assignment_lines"("orgId", "componentId");

-- CreateIndex
CREATE UNIQUE INDEX "salary_assignment_lines_assignmentId_componentId_key" ON "salary_assignment_lines"("assignmentId", "componentId");

-- CreateIndex
CREATE INDEX "statutory_rules_code_state_effectiveFrom_idx" ON "statutory_rules"("code", "state", "effectiveFrom");

-- CreateIndex
CREATE INDEX "statutory_rule_checks_ruleId_idx" ON "statutory_rule_checks"("ruleId");

-- CreateIndex
CREATE UNIQUE INDEX "statutory_rule_checks_orgId_ruleId_key" ON "statutory_rule_checks"("orgId", "ruleId");

-- CreateIndex
CREATE UNIQUE INDEX "statutory_registrations_orgId_id_key" ON "statutory_registrations"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "statutory_registrations_orgId_kind_state_key" ON "statutory_registrations"("orgId", "kind", "state");

-- CreateIndex
CREATE INDEX "payroll_periods_orgId_month_idx" ON "payroll_periods"("orgId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_orgId_id_key" ON "payroll_periods"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_payGroupId_month_key" ON "payroll_periods"("payGroupId", "month");

-- CreateIndex
CREATE INDEX "payroll_inputs_periodId_employeeId_idx" ON "payroll_inputs"("periodId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_inputs_orgId_employeeId_idx" ON "payroll_inputs"("orgId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_inputs_orgId_componentId_idx" ON "payroll_inputs"("orgId", "componentId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_inputs_orgId_id_key" ON "payroll_inputs"("orgId", "id");

-- CreateIndex
CREATE INDEX "payroll_runs_orgId_status_idx" ON "payroll_runs"("orgId", "status");

-- CreateIndex
CREATE INDEX "payroll_runs_periodId_type_idx" ON "payroll_runs"("periodId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_orgId_id_key" ON "payroll_runs"("orgId", "id");

-- CreateIndex
CREATE INDEX "payroll_run_employees_orgId_employeeId_idx" ON "payroll_run_employees"("orgId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_employees_orgId_id_key" ON "payroll_run_employees"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_employees_runId_employeeId_key" ON "payroll_run_employees"("runId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_run_lines_runEmployeeId_position_idx" ON "payroll_run_lines"("runEmployeeId", "position");

-- CreateIndex
CREATE INDEX "payroll_run_lines_orgId_forMonth_idx" ON "payroll_run_lines"("orgId", "forMonth");

-- CreateIndex
CREATE INDEX "payroll_run_lines_ruleId_idx" ON "payroll_run_lines"("ruleId");

-- CreateIndex
CREATE INDEX "payroll_run_lines_orgId_inputId_idx" ON "payroll_run_lines"("orgId", "inputId");

-- CreateIndex
CREATE INDEX "payroll_run_lines_orgId_loanInstalmentId_idx" ON "payroll_run_lines"("orgId", "loanInstalmentId");

-- CreateIndex
CREATE INDEX "payroll_run_issues_runId_level_idx" ON "payroll_run_issues"("runId", "level");

-- CreateIndex
CREATE INDEX "payroll_run_issues_orgId_employeeId_idx" ON "payroll_run_issues"("orgId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_run_events_runId_createdAt_idx" ON "payroll_run_events"("runId", "createdAt");

-- CreateIndex
CREATE INDEX "payroll_jobs_status_lockedUntil_idx" ON "payroll_jobs"("status", "lockedUntil");

-- CreateIndex
CREATE INDEX "payroll_jobs_orgId_runId_idx" ON "payroll_jobs"("orgId", "runId");

-- CreateIndex
CREATE INDEX "payslips_orgId_publishedAt_idx" ON "payslips"("orgId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "payslips_orgId_runEmployeeId_key" ON "payslips"("orgId", "runEmployeeId");

-- CreateIndex
CREATE INDEX "tax_ledgers_employeeId_taxYear_idx" ON "tax_ledgers"("employeeId", "taxYear");

-- CreateIndex
CREATE INDEX "tax_ledgers_orgId_taxYear_idx" ON "tax_ledgers"("orgId", "taxYear");

-- CreateIndex
CREATE UNIQUE INDEX "tax_ledgers_orgId_runEmployeeId_key" ON "tax_ledgers"("orgId", "runEmployeeId");

-- CreateIndex
CREATE INDEX "tax_declarations_orgId_taxYear_status_idx" ON "tax_declarations"("orgId", "taxYear", "status");

-- CreateIndex
CREATE UNIQUE INDEX "tax_declarations_orgId_id_key" ON "tax_declarations"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tax_declarations_employeeId_taxYear_key" ON "tax_declarations"("employeeId", "taxYear");

-- CreateIndex
CREATE INDEX "tax_declaration_items_declarationId_idx" ON "tax_declaration_items"("declarationId");

-- CreateIndex
CREATE UNIQUE INDEX "tax_declaration_items_orgId_id_key" ON "tax_declaration_items"("orgId", "id");

-- CreateIndex
CREATE INDEX "tax_proofs_itemId_idx" ON "tax_proofs"("itemId");

-- CreateIndex
CREATE INDEX "previous_employer_incomes_employeeId_taxYear_idx" ON "previous_employer_incomes"("employeeId", "taxYear");

-- CreateIndex
CREATE INDEX "previous_employer_incomes_orgId_idx" ON "previous_employer_incomes"("orgId");

-- CreateIndex
CREATE INDEX "reimbursement_claims_orgId_status_idx" ON "reimbursement_claims"("orgId", "status");

-- CreateIndex
CREATE INDEX "reimbursement_claims_employeeId_idx" ON "reimbursement_claims"("employeeId");

-- CreateIndex
CREATE INDEX "employee_loans_orgId_status_idx" ON "employee_loans"("orgId", "status");

-- CreateIndex
CREATE INDEX "employee_loans_employeeId_idx" ON "employee_loans"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_loans_orgId_id_key" ON "employee_loans"("orgId", "id");

-- CreateIndex
CREATE INDEX "loan_instalments_orgId_dueMonth_idx" ON "loan_instalments"("orgId", "dueMonth");

-- CreateIndex
CREATE UNIQUE INDEX "loan_instalments_orgId_id_key" ON "loan_instalments"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "loan_instalments_loanId_dueMonth_key" ON "loan_instalments"("loanId", "dueMonth");

-- CreateIndex
CREATE INDEX "arrear_batches_orgId_status_idx" ON "arrear_batches"("orgId", "status");

-- CreateIndex
CREATE INDEX "arrear_batches_orgId_assignmentId_idx" ON "arrear_batches"("orgId", "assignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "arrear_batches_orgId_id_key" ON "arrear_batches"("orgId", "id");

-- CreateIndex
CREATE INDEX "arrear_lines_orgId_employeeId_idx" ON "arrear_lines"("orgId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "arrear_lines_batchId_employeeId_forMonth_componentCode_key" ON "arrear_lines"("batchId", "employeeId", "forMonth", "componentCode");

-- CreateIndex
CREATE INDEX "final_settlements_orgId_status_idx" ON "final_settlements"("orgId", "status");

-- CreateIndex
CREATE INDEX "final_settlements_employeeId_idx" ON "final_settlements"("employeeId");

-- CreateIndex
CREATE INDEX "final_settlements_orgId_runId_idx" ON "final_settlements"("orgId", "runId");

-- CreateIndex
CREATE INDEX "final_settlements_orgId_clearanceId_idx" ON "final_settlements"("orgId", "clearanceId");

-- CreateIndex
CREATE UNIQUE INDEX "final_settlements_orgId_id_key" ON "final_settlements"("orgId", "id");

-- CreateIndex
CREATE INDEX "final_settlement_lines_settlementId_position_idx" ON "final_settlement_lines"("settlementId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "company_bank_accounts_orgId_id_key" ON "company_bank_accounts"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "company_bank_accounts_orgId_name_key" ON "company_bank_accounts"("orgId", "name");

-- CreateIndex
CREATE INDEX "payout_batches_orgId_status_idx" ON "payout_batches"("orgId", "status");

-- CreateIndex
CREATE INDEX "payout_batches_orgId_runId_idx" ON "payout_batches"("orgId", "runId");

-- CreateIndex
CREATE INDEX "payout_batches_orgId_bankAccountId_idx" ON "payout_batches"("orgId", "bankAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "payout_batches_orgId_id_key" ON "payout_batches"("orgId", "id");

-- CreateIndex
CREATE INDEX "payout_items_batchId_idx" ON "payout_items"("batchId");

-- CreateIndex
CREATE INDEX "payout_items_orgId_runEmployeeId_idx" ON "payout_items"("orgId", "runEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "salary_holds_orgId_runEmployeeId_key" ON "salary_holds"("orgId", "runEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_orgId_id_key" ON "ledger_accounts"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_orgId_code_key" ON "ledger_accounts"("orgId", "code");

-- CreateIndex
CREATE INDEX "component_accounts_orgId_debitAccountId_idx" ON "component_accounts"("orgId", "debitAccountId");

-- CreateIndex
CREATE INDEX "component_accounts_orgId_creditAccountId_idx" ON "component_accounts"("orgId", "creditAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "component_accounts_orgId_componentId_key" ON "component_accounts"("orgId", "componentId");

-- CreateIndex
CREATE INDEX "journal_batches_orgId_runId_idx" ON "journal_batches"("orgId", "runId");

-- CreateIndex
CREATE UNIQUE INDEX "journal_batches_orgId_id_key" ON "journal_batches"("orgId", "id");

-- CreateIndex
CREATE INDEX "journal_lines_journalId_position_idx" ON "journal_lines"("journalId", "position");

-- CreateIndex
CREATE INDEX "journal_lines_orgId_accountId_idx" ON "journal_lines"("orgId", "accountId");

-- CreateIndex
CREATE INDEX "statutory_filings_orgId_status_dueDate_idx" ON "statutory_filings"("orgId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "statutory_filings_orgId_registrationId_idx" ON "statutory_filings"("orgId", "registrationId");

-- CreateIndex
CREATE INDEX "statutory_filings_orgId_runId_idx" ON "statutory_filings"("orgId", "runId");

-- CreateIndex
CREATE INDEX "report_exports_orgId_createdAt_idx" ON "report_exports"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "employees_orgId_id_key" ON "employees"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "clearances_orgId_id_key" ON "clearances"("orgId", "id");

-- AddForeignKey
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_groups" ADD CONSTRAINT "pay_groups_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_payroll_profiles" ADD CONSTRAINT "employee_payroll_profiles_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_payroll_profiles" ADD CONSTRAINT "employee_payroll_profiles_orgId_payGroupId_fkey" FOREIGN KEY ("orgId", "payGroupId") REFERENCES "pay_groups"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_components" ADD CONSTRAINT "salary_components_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_versions" ADD CONSTRAINT "salary_structure_versions_orgId_structureId_fkey" FOREIGN KEY ("orgId", "structureId") REFERENCES "salary_structures"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_lines" ADD CONSTRAINT "salary_structure_lines_orgId_versionId_fkey" FOREIGN KEY ("orgId", "versionId") REFERENCES "salary_structure_versions"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_lines" ADD CONSTRAINT "salary_structure_lines_orgId_componentId_fkey" FOREIGN KEY ("orgId", "componentId") REFERENCES "salary_components"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_assignments" ADD CONSTRAINT "salary_assignments_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_assignments" ADD CONSTRAINT "salary_assignments_orgId_versionId_fkey" FOREIGN KEY ("orgId", "versionId") REFERENCES "salary_structure_versions"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_assignment_lines" ADD CONSTRAINT "salary_assignment_lines_orgId_assignmentId_fkey" FOREIGN KEY ("orgId", "assignmentId") REFERENCES "salary_assignments"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_assignment_lines" ADD CONSTRAINT "salary_assignment_lines_orgId_componentId_fkey" FOREIGN KEY ("orgId", "componentId") REFERENCES "salary_components"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_rule_checks" ADD CONSTRAINT "statutory_rule_checks_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_rule_checks" ADD CONSTRAINT "statutory_rule_checks_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "statutory_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_registrations" ADD CONSTRAINT "statutory_registrations_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_orgId_payGroupId_fkey" FOREIGN KEY ("orgId", "payGroupId") REFERENCES "pay_groups"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_orgId_periodId_fkey" FOREIGN KEY ("orgId", "periodId") REFERENCES "payroll_periods"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_orgId_componentId_fkey" FOREIGN KEY ("orgId", "componentId") REFERENCES "salary_components"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_orgId_periodId_fkey" FOREIGN KEY ("orgId", "periodId") REFERENCES "payroll_periods"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_orgId_runEmployeeId_fkey" FOREIGN KEY ("orgId", "runEmployeeId") REFERENCES "payroll_run_employees"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "statutory_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_orgId_inputId_fkey" FOREIGN KEY ("orgId", "inputId") REFERENCES "payroll_inputs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_orgId_loanInstalmentId_fkey" FOREIGN KEY ("orgId", "loanInstalmentId") REFERENCES "loan_instalments"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_issues" ADD CONSTRAINT "payroll_run_issues_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_issues" ADD CONSTRAINT "payroll_run_issues_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_events" ADD CONSTRAINT "payroll_run_events_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_jobs" ADD CONSTRAINT "payroll_jobs_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_jobs" ADD CONSTRAINT "payroll_jobs_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_orgId_runEmployeeId_fkey" FOREIGN KEY ("orgId", "runEmployeeId") REFERENCES "payroll_run_employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_ledgers" ADD CONSTRAINT "tax_ledgers_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_ledgers" ADD CONSTRAINT "tax_ledgers_orgId_runEmployeeId_fkey" FOREIGN KEY ("orgId", "runEmployeeId") REFERENCES "payroll_run_employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_declarations" ADD CONSTRAINT "tax_declarations_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_declaration_items" ADD CONSTRAINT "tax_declaration_items_orgId_declarationId_fkey" FOREIGN KEY ("orgId", "declarationId") REFERENCES "tax_declarations"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_proofs" ADD CONSTRAINT "tax_proofs_orgId_itemId_fkey" FOREIGN KEY ("orgId", "itemId") REFERENCES "tax_declaration_items"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "previous_employer_incomes" ADD CONSTRAINT "previous_employer_incomes_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reimbursement_claims" ADD CONSTRAINT "reimbursement_claims_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_loans" ADD CONSTRAINT "employee_loans_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_instalments" ADD CONSTRAINT "loan_instalments_orgId_loanId_fkey" FOREIGN KEY ("orgId", "loanId") REFERENCES "employee_loans"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arrear_batches" ADD CONSTRAINT "arrear_batches_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arrear_batches" ADD CONSTRAINT "arrear_batches_orgId_assignmentId_fkey" FOREIGN KEY ("orgId", "assignmentId") REFERENCES "salary_assignments"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arrear_lines" ADD CONSTRAINT "arrear_lines_orgId_batchId_fkey" FOREIGN KEY ("orgId", "batchId") REFERENCES "arrear_batches"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arrear_lines" ADD CONSTRAINT "arrear_lines_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "final_settlements" ADD CONSTRAINT "final_settlements_orgId_employeeId_fkey" FOREIGN KEY ("orgId", "employeeId") REFERENCES "employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "final_settlements" ADD CONSTRAINT "final_settlements_orgId_clearanceId_fkey" FOREIGN KEY ("orgId", "clearanceId") REFERENCES "clearances"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "final_settlements" ADD CONSTRAINT "final_settlements_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "final_settlement_lines" ADD CONSTRAINT "final_settlement_lines_orgId_settlementId_fkey" FOREIGN KEY ("orgId", "settlementId") REFERENCES "final_settlements"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_bank_accounts" ADD CONSTRAINT "company_bank_accounts_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_batches" ADD CONSTRAINT "payout_batches_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_batches" ADD CONSTRAINT "payout_batches_orgId_bankAccountId_fkey" FOREIGN KEY ("orgId", "bankAccountId") REFERENCES "company_bank_accounts"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_items" ADD CONSTRAINT "payout_items_orgId_batchId_fkey" FOREIGN KEY ("orgId", "batchId") REFERENCES "payout_batches"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_items" ADD CONSTRAINT "payout_items_orgId_runEmployeeId_fkey" FOREIGN KEY ("orgId", "runEmployeeId") REFERENCES "payroll_run_employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_holds" ADD CONSTRAINT "salary_holds_orgId_runEmployeeId_fkey" FOREIGN KEY ("orgId", "runEmployeeId") REFERENCES "payroll_run_employees"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_accounts" ADD CONSTRAINT "component_accounts_orgId_componentId_fkey" FOREIGN KEY ("orgId", "componentId") REFERENCES "salary_components"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_accounts" ADD CONSTRAINT "component_accounts_orgId_debitAccountId_fkey" FOREIGN KEY ("orgId", "debitAccountId") REFERENCES "ledger_accounts"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_accounts" ADD CONSTRAINT "component_accounts_orgId_creditAccountId_fkey" FOREIGN KEY ("orgId", "creditAccountId") REFERENCES "ledger_accounts"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_batches" ADD CONSTRAINT "journal_batches_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_orgId_journalId_fkey" FOREIGN KEY ("orgId", "journalId") REFERENCES "journal_batches"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_orgId_accountId_fkey" FOREIGN KEY ("orgId", "accountId") REFERENCES "ledger_accounts"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_filings" ADD CONSTRAINT "statutory_filings_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_filings" ADD CONSTRAINT "statutory_filings_orgId_registrationId_fkey" FOREIGN KEY ("orgId", "registrationId") REFERENCES "statutory_registrations"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statutory_filings" ADD CONSTRAINT "statutory_filings_orgId_runId_fkey" FOREIGN KEY ("orgId", "runId") REFERENCES "payroll_runs"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Rules that Prisma cannot describe. Keep them when a later migration touches these tables.
-- ---------------------------------------------------------------------------

-- Needed to forbid overlapping dates for the same person or rule
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Dates and amounts

ALTER TABLE "salary_assignments" ADD CONSTRAINT "salary_assignments_no_overlap"
  EXCLUDE USING gist ("employeeId" WITH =, daterange("effectiveFrom", "effectiveTo", '[]') WITH &&) WHERE ("status" = 'APPROVED');
ALTER TABLE "statutory_rules" ADD CONSTRAINT "statutory_rules_no_overlap"
  EXCLUDE USING gist ("code" WITH =, (COALESCE("state", '')) WITH =, daterange("effectiveFrom", "effectiveTo", '[]') WITH &&);

ALTER TABLE "pay_groups" ADD CONSTRAINT "pay_groups_days" CHECK ("cutoffDay" BETWEEN 1 AND 31 AND "payDay" BETWEEN 1 AND 31);
ALTER TABLE "salary_structure_lines" ADD CONSTRAINT "salary_structure_lines_method" CHECK (
  ("method" = 'REMAINDER') = ("value" IS NULL) AND ("method" = 'PERCENT_OF_COMPONENT') = ("basedOnCode" IS NOT NULL) AND ("value" IS NULL OR "value" >= 0));
ALTER TABLE "salary_assignments" ADD CONSTRAINT "salary_assignments_ctc" CHECK ("ctcYear" > 0);
ALTER TABLE "salary_assignment_lines" ADD CONSTRAINT "salary_assignment_lines_amount" CHECK ("monthAmount" >= 0);
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_month" CHECK (EXTRACT(DAY FROM "month") = 1);
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_value" CHECK (("amount" IS NULL) <> ("units" IS NULL));
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_net" CHECK ("net" = "gross" - "deductions" + "reimbursements" AND "net" >= 0);
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_days" CHECK ("paidDays" >= 0 AND "unpaidDays" >= 0 AND "paidDays" + "unpaidDays" <= "daysInMonth");
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_month" CHECK (EXTRACT(DAY FROM "forMonth") = 1);
ALTER TABLE "payroll_run_issues" ADD CONSTRAINT "payroll_run_issues_accept" CHECK ("acceptedById" IS NULL OR "level" = 'WARNING');
ALTER TABLE "tax_ledgers" ADD CONSTRAINT "tax_ledgers_values" CHECK (
  "taxYear" ~ '^\d{4}-\d{2}$' AND EXTRACT(DAY FROM "month") = 1 AND ("source" = 'RUN') = ("runEmployeeId" IS NOT NULL));
ALTER TABLE "tax_declarations" ADD CONSTRAINT "tax_declarations_year" CHECK ("taxYear" ~ '^\d{4}-\d{2}$');
ALTER TABLE "tax_declaration_items" ADD CONSTRAINT "tax_declaration_items_amounts" CHECK ("declared" >= 0 AND ("accepted" IS NULL OR "accepted" BETWEEN 0 AND "declared"));
ALTER TABLE "previous_employer_incomes" ADD CONSTRAINT "previous_employer_incomes_values" CHECK (
  "taxYear" ~ '^\d{4}-\d{2}$' AND "taxableIncome" >= 0 AND "taxDeducted" >= 0 AND "professionalTax" >= 0 AND "providentFund" >= 0);
ALTER TABLE "reimbursement_claims" ADD CONSTRAINT "reimbursement_claims_amounts" CHECK ("amount" > 0 AND ("approved" IS NULL OR "approved" BETWEEN 0 AND "amount"));
ALTER TABLE "employee_loans" ADD CONSTRAINT "employee_loans_amounts" CHECK ("principal" > 0 AND "interestRate" >= 0 AND "instalmentNo" > 0 AND "balance" >= 0);
ALTER TABLE "loan_instalments" ADD CONSTRAINT "loan_instalments_amounts" CHECK (
  EXTRACT(DAY FROM "dueMonth") = 1 AND "principal" >= 0 AND "interest" >= 0 AND "recovered" BETWEEN 0 AND "principal" + "interest");
ALTER TABLE "arrear_lines" ADD CONSTRAINT "arrear_lines_month" CHECK (EXTRACT(DAY FROM "forMonth") = 1);
ALTER TABLE "payout_items" ADD CONSTRAINT "payout_items_amount" CHECK ("amount" > 0);
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_one_side" CHECK ("debit" >= 0 AND "credit" >= 0 AND ("debit" = 0) <> ("credit" = 0));
ALTER TABLE "statutory_filings" ADD CONSTRAINT "statutory_filings_filed" CHECK ("periodEnd" >= "periodStart" AND ("status" = 'FILED') = ("filedOn" IS NOT NULL));

-- 2. Nobody decides alone, unless the company allows it and the record says so

ALTER TABLE "salary_assignments" ADD CONSTRAINT "salary_assignments_two_people" CHECK (
  "status" <> 'APPROVED' OR ("decidedById" IS NOT NULL AND ("decidedById" <> "createdById" OR "onePersonApproved")));
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_two_people" CHECK (
  "status" NOT IN ('APPROVED', 'LOCKED', 'PAID') OR ("approvedById" IS NOT NULL AND ("approvedById" <> "preparedById" OR "onePersonApproved")));
ALTER TABLE "payout_batches" ADD CONSTRAINT "payout_batches_two_people" CHECK (
  "status" NOT IN ('RELEASED', 'COMPLETED') OR ("releasedById" IS NOT NULL AND ("releasedById" <> "createdById" OR "onePersonApproved")));

-- 3. Nothing is paid twice

CREATE UNIQUE INDEX "payroll_runs_one_regular" ON "payroll_runs"("periodId") WHERE "type" = 'REGULAR' AND "status" <> 'CANCELLED';
CREATE UNIQUE INDEX "payroll_runs_one_open_off_cycle" ON "payroll_runs"("periodId") WHERE "type" = 'OFF_CYCLE' AND "status" NOT IN ('LOCKED', 'PAID', 'CANCELLED');
CREATE UNIQUE INDEX "payroll_inputs_source_once" ON "payroll_inputs"("orgId", "source", "sourceId") WHERE "sourceId" IS NOT NULL AND "status" <> 'CANCELLED';
CREATE UNIQUE INDEX "payout_items_person_once" ON "payout_items"("runEmployeeId") WHERE "status" IN ('PENDING', 'PAID');
CREATE UNIQUE INDEX "final_settlements_one_open" ON "final_settlements"("employeeId", "lastDay") WHERE "status" <> 'CANCELLED';
CREATE UNIQUE INDEX "tax_ledgers_import_once" ON "tax_ledgers"("employeeId", "month") WHERE "source" = 'IMPORT';

-- 4. States of a run, and results that cannot change after they are sent for approval

CREATE FUNCTION payroll_run_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
    (OLD."status" = 'LOCKED' AND NEW."status" IN ('REVIEW', 'PAID'))
  ) THEN RAISE EXCEPTION 'A payroll run cannot go from % to %', OLD."status", NEW."status"; END IF;
  -- The row lock of this update makes a new payout batch wait, see payout_batch_guard
  IF OLD."status" = 'LOCKED' AND NEW."status" = 'REVIEW'
    AND EXISTS (SELECT 1 FROM "payout_batches" b WHERE b."runId" = OLD."id" AND b."status" <> 'CANCELLED') THEN
    RAISE EXCEPTION 'A payroll run with a payment batch cannot be unlocked';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "payroll_runs_guard" BEFORE UPDATE OR DELETE ON "payroll_runs" FOR EACH ROW EXECUTE FUNCTION payroll_run_guard();

-- FOR SHARE: a change of state waits until this result is written, and the other way round
CREATE FUNCTION payroll_run_must_be_open(run_id text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s "PayrollRunStatus";
BEGIN
  SELECT "status" INTO s FROM "payroll_runs" WHERE "id" = run_id FOR SHARE;
  IF s IN ('SUBMITTED', 'APPROVED', 'LOCKED', 'PAID', 'CANCELLED') THEN RAISE EXCEPTION 'The results of a payroll run in state % cannot be changed', s; END IF;
END $$;

CREATE FUNCTION payroll_result_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM payroll_run_must_be_open(OLD."runId"); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM payroll_run_must_be_open(NEW."runId"); RETURN NEW; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "payroll_run_employees_guard" BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_employees" FOR EACH ROW EXECUTE FUNCTION payroll_result_guard();
CREATE TRIGGER "payroll_run_issues_guard" BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_issues" FOR EACH ROW EXECUTE FUNCTION payroll_result_guard();

CREATE FUNCTION payroll_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM payroll_run_must_be_open((SELECT "runId" FROM "payroll_run_employees" WHERE "id" = OLD."runEmployeeId")); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM payroll_run_must_be_open((SELECT "runId" FROM "payroll_run_employees" WHERE "id" = NEW."runEmployeeId")); RETURN NEW; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "payroll_run_lines_guard" BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_lines" FOR EACH ROW EXECUTE FUNCTION payroll_line_guard();

-- 5. Agreed salaries and structures in use stay as they are

CREATE FUNCTION salary_assignment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'APPROVED' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'An approved salary cannot be deleted'; END IF;
  -- Only the last day may be set, when the next salary starts
  IF (NEW."employeeId", NEW."versionId", NEW."ctcYear", NEW."effectiveFrom", NEW."status", NEW."createdById", NEW."decidedById")
    IS DISTINCT FROM (OLD."employeeId", OLD."versionId", OLD."ctcYear", OLD."effectiveFrom", OLD."status", OLD."createdById", OLD."decidedById")
  THEN RAISE EXCEPTION 'An approved salary cannot be changed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "salary_assignments_guard" BEFORE UPDATE OR DELETE ON "salary_assignments" FOR EACH ROW EXECUTE FUNCTION salary_assignment_guard();

CREATE FUNCTION salary_assignment_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "salary_assignments" a WHERE a."status" = 'APPROVED'
    AND ((TG_OP <> 'INSERT' AND a."id" = OLD."assignmentId") OR (TG_OP <> 'DELETE' AND a."id" = NEW."assignmentId")))
  THEN RAISE EXCEPTION 'An approved salary cannot be changed'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER "salary_assignment_lines_guard" BEFORE INSERT OR UPDATE OR DELETE ON "salary_assignment_lines" FOR EACH ROW EXECUTE FUNCTION salary_assignment_line_guard();

CREATE FUNCTION salary_structure_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "salary_structure_versions" v WHERE v."status" <> 'DRAFT'
    AND ((TG_OP <> 'INSERT' AND v."id" = OLD."versionId") OR (TG_OP <> 'DELETE' AND v."id" = NEW."versionId")))
  THEN RAISE EXCEPTION 'A salary structure in use cannot be changed. Make a new version'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER "salary_structure_lines_guard" BEFORE INSERT OR UPDATE OR DELETE ON "salary_structure_lines" FOR EACH ROW EXECUTE FUNCTION salary_structure_line_guard();

-- 6. Payments come only from locked runs of real companies

CREATE FUNCTION payout_batch_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "PayrollRunStatus"; n int; t numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN RAISE EXCEPTION 'A payment batch in state % cannot be deleted', OLD."status"; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN RAISE EXCEPTION 'A payment batch starts as a draft'; END IF;
    SELECT "status" INTO s FROM "payroll_runs" WHERE "id" = NEW."runId" FOR SHARE;
    IF s IS DISTINCT FROM 'LOCKED' THEN RAISE EXCEPTION 'Only a locked payroll run can be paid'; END IF;
    IF EXISTS (SELECT 1 FROM "organizations" WHERE "id" = NEW."orgId" AND "sandboxOfId" IS NOT NULL) THEN
      RAISE EXCEPTION 'A sandbox cannot make payments';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW."orgId", NEW."runId") IS DISTINCT FROM (OLD."orgId", OLD."runId") THEN RAISE EXCEPTION 'A payment batch cannot move to another run'; END IF;
  IF NEW."status" <> OLD."status" AND NOT (
    (OLD."status" = 'DRAFT' AND NEW."status" IN ('RELEASED', 'CANCELLED')) OR (OLD."status" = 'RELEASED' AND NEW."status" = 'COMPLETED')
  ) THEN RAISE EXCEPTION 'A payment batch cannot go from % to %', OLD."status", NEW."status"; END IF;
  IF OLD."status" <> 'DRAFT' AND (NEW."bankAccountId", NEW."itemCount", NEW."total", NEW."createdById", NEW."releasedById")
    IS DISTINCT FROM (OLD."bankAccountId", OLD."itemCount", OLD."total", OLD."createdById", OLD."releasedById")
  THEN RAISE EXCEPTION 'A released payment batch cannot be changed'; END IF;
  IF OLD."status" = 'DRAFT' AND NEW."status" = 'RELEASED' THEN
    SELECT COUNT(*), COALESCE(SUM("amount"), 0) INTO n, t FROM "payout_items" WHERE "batchId" = NEW."id" AND "status" = 'PENDING';
    IF n = 0 OR n <> NEW."itemCount" OR t <> NEW."total" THEN RAISE EXCEPTION 'The total of the payment batch does not match its people'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "payout_batches_guard" BEFORE INSERT OR UPDATE OR DELETE ON "payout_batches" FOR EACH ROW EXECUTE FUNCTION payout_batch_guard();

CREATE FUNCTION payout_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "payout_batches"; p "payroll_run_employees";
BEGIN
  SELECT * INTO b FROM "payout_batches" WHERE "id" = COALESCE(NEW."batchId", OLD."batchId") FOR SHARE;
  IF TG_OP = 'UPDATE' AND (NEW."orgId", NEW."batchId", NEW."runEmployeeId", NEW."amount", NEW."accountLast4")
    IS DISTINCT FROM (OLD."orgId", OLD."batchId", OLD."runEmployeeId", OLD."amount", OLD."accountLast4")
  THEN RAISE EXCEPTION 'A payment cannot be changed'; END IF;
  IF TG_OP = 'UPDATE' THEN RETURN NEW; END IF;
  IF b."status" <> 'DRAFT' THEN RAISE EXCEPTION 'A released payment batch cannot be changed'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT * INTO p FROM "payroll_run_employees" WHERE "id" = NEW."runEmployeeId";
  IF p."runId" IS DISTINCT FROM b."runId" THEN RAISE EXCEPTION 'The person is not in this payroll run'; END IF;
  IF p."net" <> NEW."amount" THEN RAISE EXCEPTION 'The payment is not the net salary'; END IF;
  IF EXISTS (SELECT 1 FROM "salary_holds" WHERE "runEmployeeId" = NEW."runEmployeeId" AND "releasedAt" IS NULL) THEN RAISE EXCEPTION 'This salary is on hold'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "payout_items_guard" BEFORE INSERT OR UPDATE OR DELETE ON "payout_items" FOR EACH ROW EXECUTE FUNCTION payout_item_guard();

-- 7. A journal leaves the draft state only when debit equals credit

CREATE FUNCTION journal_batch_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d numeric; c numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN RAISE EXCEPTION 'A finished journal cannot be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN RAISE EXCEPTION 'A journal starts as a draft'; END IF;
    RETURN NEW;
  END IF;
  IF OLD."status" <> 'DRAFT' AND NEW."status" = 'DRAFT' THEN RAISE EXCEPTION 'A finished journal cannot be opened again'; END IF;
  IF OLD."status" = 'DRAFT' AND NEW."status" <> 'DRAFT' THEN
    SELECT SUM("debit"), SUM("credit") INTO d, c FROM "journal_lines" WHERE "journalId" = NEW."id";
    IF d IS NULL OR d <> c THEN RAISE EXCEPTION 'The journal does not balance'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "journal_batches_guard" BEFORE INSERT OR UPDATE OR DELETE ON "journal_batches" FOR EACH ROW EXECUTE FUNCTION journal_batch_guard();

CREATE FUNCTION journal_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "JournalStatus";
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."journalId" <> OLD."journalId" THEN RAISE EXCEPTION 'A journal line cannot move'; END IF;
  SELECT "status" INTO s FROM "journal_batches" WHERE "id" = COALESCE(NEW."journalId", OLD."journalId") FOR SHARE;
  IF s <> 'DRAFT' THEN RAISE EXCEPTION 'A finished journal cannot be changed'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER "journal_lines_guard" BEFORE INSERT OR UPDATE OR DELETE ON "journal_lines" FOR EACH ROW EXECUTE FUNCTION journal_line_guard();

-- 8. Histories are only added to

CREATE FUNCTION payroll_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The history in % cannot be changed', TG_TABLE_NAME;
END $$;
CREATE TRIGGER "payroll_run_events_guard" BEFORE UPDATE OR DELETE ON "payroll_run_events" FOR EACH ROW EXECUTE FUNCTION payroll_history_guard();
CREATE TRIGGER "report_exports_guard" BEFORE UPDATE OR DELETE ON "report_exports" FOR EACH ROW EXECUTE FUNCTION payroll_history_guard();

-- 9. Company separation. Payroll code works as the role payroll_app inside withPayroll()
-- (server/payroll/db.ts). That role sees only rows of the company in app.org_id. Row level security
-- does not stop a database user with BYPASSRLS, which hosted databases often give to the owner,
-- so the change of role is what makes it work there.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'payroll_app') THEN
    CREATE ROLE payroll_app NOLOGIN;
  END IF;
  IF NOT pg_has_role(current_user, 'payroll_app', 'MEMBER') OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    EXECUTE format('GRANT payroll_app TO %I', current_user);
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO payroll_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payroll_settings',
    'pay_groups',
    'employee_payroll_profiles',
    'salary_components',
    'salary_structures',
    'salary_structure_versions',
    'salary_structure_lines',
    'salary_assignments',
    'salary_assignment_lines',
    'statutory_rule_checks',
    'statutory_registrations',
    'payroll_periods',
    'payroll_inputs',
    'payroll_runs',
    'payroll_run_employees',
    'payroll_run_lines',
    'payroll_run_issues',
    'payroll_run_events',
    'payroll_jobs',
    'payslips',
    'tax_ledgers',
    'tax_declarations',
    'tax_declaration_items',
    'tax_proofs',
    'previous_employer_incomes',
    'reimbursement_claims',
    'employee_loans',
    'loan_instalments',
    'arrear_batches',
    'arrear_lines',
    'final_settlements',
    'final_settlement_lines',
    'company_bank_accounts',
    'payout_batches',
    'payout_items',
    'salary_holds',
    'ledger_accounts',
    'component_accounts',
    'journal_batches',
    'journal_lines',
    'statutory_filings',
    'report_exports'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY company ON %I USING ("orgId" = current_setting(''app.org_id'', true)) WITH CHECK ("orgId" = current_setting(''app.org_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO payroll_app', t);
  END LOOP;
END $$;

REVOKE UPDATE, DELETE ON "payroll_run_events", "report_exports", "statutory_rule_checks" FROM payroll_app;
GRANT SELECT ON "statutory_rules" TO payroll_app;

-- What payroll reads from the rest of the HRMS. These tables have no row level security: always filter by orgId
GRANT SELECT ON "organizations", "employees", "departments", "locations", "holidays", "attendance_records", "leave_requests", "leave_types",
  "leave_balances", "lop_adjustments", "employee_payments", "travel_expenses", "clearances", "clearance_steps", "salary_bands" TO payroll_app;
GRANT SELECT, INSERT ON "audit_logs", "notifications" TO payroll_app;
