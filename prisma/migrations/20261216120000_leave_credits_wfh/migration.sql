-- CreateEnum
CREATE TYPE "LeaveCreditKind" AS ENUM ('GRANT', 'COMP_OFF');

-- AlterTable
ALTER TABLE "leave_balances" ADD COLUMN     "creditLeft" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "creditUsed" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "leave_credits" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "LeaveCreditKind" NOT NULL,
    "leaveTypeId" TEXT,
    "days" DOUBLE PRECISION NOT NULL,
    "startsOn" DATE NOT NULL,
    "validUntil" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wfh_requests" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "days" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "approverId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wfh_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leave_credits_orgId_kind_status_idx" ON "leave_credits"("orgId", "kind", "status");

-- CreateIndex
CREATE INDEX "leave_credits_employeeId_status_idx" ON "leave_credits"("employeeId", "status");

-- CreateIndex
CREATE INDEX "wfh_requests_orgId_status_fromDate_idx" ON "wfh_requests"("orgId", "status", "fromDate");

-- CreateIndex
CREATE INDEX "wfh_requests_employeeId_fromDate_idx" ON "wfh_requests"("employeeId", "fromDate");

-- AddForeignKey
ALTER TABLE "leave_credits" ADD CONSTRAINT "leave_credits_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_credits" ADD CONSTRAINT "leave_credits_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "leave_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wfh_requests" ADD CONSTRAINT "wfh_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
