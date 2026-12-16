-- AlterTable
ALTER TABLE "employee_documents" ADD COLUMN     "contentType" TEXT;

-- CreateIndex
CREATE INDEX "employee_documents_orgId_employeeId_idx" ON "employee_documents"("orgId", "employeeId");
