-- AlterTable
ALTER TABLE "payroll_settings" ADD COLUMN     "overtimeHours" DECIMAL(4,2),
ADD COLUMN     "overtimeTimes" DECIMAL(4,2);

-- Prisma does not know these rules
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_overtime" CHECK (
  ("overtimeHours" IS NULL) = ("overtimeTimes" IS NULL) AND ("overtimeHours" IS NULL OR ("overtimeHours" > 0 AND "overtimeHours" <= 24 AND "overtimeTimes" > 0)));
-- The same bonus entered by hand or from a file twice would be paid twice
CREATE UNIQUE INDEX "payroll_inputs_entered_once" ON "payroll_inputs"("periodId", "employeeId", "componentId") WHERE "status" = 'ACTIVE' AND "source" IN ('MANUAL', 'IMPORT');
