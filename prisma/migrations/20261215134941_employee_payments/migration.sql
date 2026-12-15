-- AlterTable
ALTER TABLE "profile_change_requests" ADD COLUMN     "payment" TEXT;

-- CreateTable
CREATE TABLE "employee_payments" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "sealed" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "employee_payments_employeeId_key" ON "employee_payments"("employeeId");

-- CreateIndex
CREATE INDEX "employee_payments_orgId_idx" ON "employee_payments"("orgId");

-- AddForeignKey
ALTER TABLE "employee_payments" ADD CONSTRAINT "employee_payments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
