-- AlterTable
ALTER TABLE "leave_requests" ADD COLUMN     "lopDays" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "leave_types" ADD COLUMN     "lopWhenShort" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "lop_adjustments" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "days" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lop_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lop_adjustments_orgId_month_idx" ON "lop_adjustments"("orgId", "month");

-- AddForeignKey
ALTER TABLE "lop_adjustments" ADD CONSTRAINT "lop_adjustments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

