-- AlterTable
ALTER TABLE "employee_payroll_profiles" ADD COLUMN     "pensionMember" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ptTable" TEXT;

-- Prisma does not know this rule
ALTER TABLE "employee_payroll_profiles" ADD CONSTRAINT "employee_payroll_profiles_pt_table" CHECK ("ptTable" IS NULL OR "ptTable" IN ('male', 'female'));
