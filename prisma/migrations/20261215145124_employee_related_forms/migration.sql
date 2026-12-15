-- AlterTable
ALTER TABLE "employee_documents" ADD COLUMN     "formId" TEXT;

-- CreateTable
CREATE TABLE "employee_forms" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "form" TEXT NOT NULL,
    "number" INTEGER,
    "values" JSONB NOT NULL,
    "status" "ProfileRequestStatus",
    "reason" TEXT,
    "createdById" TEXT,
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_forms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_forms_orgId_status_idx" ON "employee_forms"("orgId", "status");

-- CreateIndex
CREATE INDEX "employee_forms_employeeId_idx" ON "employee_forms"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_forms_orgId_form_number_key" ON "employee_forms"("orgId", "form", "number");

-- CreateIndex
CREATE INDEX "employee_documents_formId_idx" ON "employee_documents"("formId");

-- AddForeignKey
ALTER TABLE "employee_forms" ADD CONSTRAINT "employee_forms_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_formId_fkey" FOREIGN KEY ("formId") REFERENCES "employee_forms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
