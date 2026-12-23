-- CreateEnum
CREATE TYPE "FormFieldType" AS ENUM ('TEXT', 'NUMBER', 'EMAIL', 'DATE', 'DROPDOWN', 'RADIO', 'CHECKBOX', 'FILE', 'TEXTAREA');

-- AlterTable
ALTER TABLE "joiners" ADD COLUMN "templateId" TEXT;

-- CreateTable
CREATE TABLE "form_templates" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "form_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_fields" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" "FormFieldType" NOT NULL DEFAULT 'TEXT',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "help" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "form_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "joiner_field_responses" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "joinerId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" TEXT,
    "fileUrl" TEXT,
    "contentType" TEXT,
    "fileSize" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "joiner_field_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "form_templates_orgId_archived_idx" ON "form_templates"("orgId", "archived");

-- CreateIndex
CREATE INDEX "form_fields_orgId_templateId_idx" ON "form_fields"("orgId", "templateId");

-- CreateIndex
CREATE UNIQUE INDEX "form_fields_templateId_key_key" ON "form_fields"("templateId", "key");

-- CreateIndex
CREATE INDEX "joiner_field_responses_orgId_joinerId_idx" ON "joiner_field_responses"("orgId", "joinerId");

-- CreateIndex
CREATE UNIQUE INDEX "joiner_field_responses_joinerId_fieldKey_key" ON "joiner_field_responses"("joinerId", "fieldKey");

-- AddForeignKey
ALTER TABLE "form_fields" ADD CONSTRAINT "form_fields_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "form_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "joiner_field_responses" ADD CONSTRAINT "joiner_field_responses_joinerId_fkey" FOREIGN KEY ("joinerId") REFERENCES "joiners"("id") ON DELETE CASCADE ON UPDATE CASCADE;
