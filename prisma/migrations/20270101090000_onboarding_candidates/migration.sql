-- CreateEnum
CREATE TYPE "OnboardingStage" AS ENUM ('INVITE_NOT_SENT', 'INVITED', 'FILLING_IN', 'SUBMITTED', 'CHANGES_REQUESTED', 'READY', 'CONVERTED');

-- CreateEnum
CREATE TYPE "DocStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateTable
CREATE TABLE "joiners" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "personalEmail" TEXT NOT NULL,
    "mobile" TEXT,
    "designation" TEXT,
    "joiningDate" DATE,
    "location" TEXT,
    "reportingManagerId" TEXT,
    "reportingManagerName" TEXT,
    "level" TEXT,
    "employeeType" TEXT,
    "serviceLine" TEXT,
    "serviceRegion" TEXT,
    "wfhCategory" TEXT,
    "officialEmail" TEXT,
    "dateOfBirth" DATE,
    "fatherName" TEXT,
    "gender" TEXT,
    "bloodGroup" TEXT,
    "maritalStatus" TEXT,
    "weddingDate" DATE,
    "emergencyName" TEXT,
    "emergencyNumber" TEXT,
    "aboutMe" TEXT,
    "curStreet" TEXT,
    "curArea" TEXT,
    "curCity" TEXT,
    "curState" TEXT,
    "curPin" TEXT,
    "curCountry" TEXT,
    "permSame" BOOLEAN NOT NULL DEFAULT false,
    "permStreet" TEXT,
    "permCity" TEXT,
    "permState" TEXT,
    "permPin" TEXT,
    "permCountry" TEXT,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isFresher" BOOLEAN NOT NULL DEFAULT false,
    "noDependents" BOOLEAN NOT NULL DEFAULT false,
    "passportNumber" TEXT,
    "passportExpiry" DATE,
    "declaredAt" TIMESTAMP(3),
    "sectionsDone" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stage" "OnboardingStage" NOT NULL DEFAULT 'INVITE_NOT_SENT',
    "changesNote" TEXT,
    "linkSentAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "token" TEXT,
    "tokenExpiry" TIMESTAMP(3),
    "otpHash" TEXT,
    "otpExpiry" TIMESTAMP(3),
    "convertedEmployeeId" TEXT,
    "convertedAt" TIMESTAMP(3),
    "scheduledConvertAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "joiners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "joiner_documents" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "joinerId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "contentType" TEXT,
    "fileSize" INTEGER,
    "status" "DocStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionNote" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "joiner_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "joiner_education" (
    "id" TEXT NOT NULL,
    "joinerId" TEXT NOT NULL,
    "school" TEXT,
    "degree" TEXT,
    "field" TEXT,
    "completion" TEXT,
    "interests" TEXT,
    "notes" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "joiner_education_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "joiner_experience" (
    "id" TEXT NOT NULL,
    "joinerId" TEXT NOT NULL,
    "company" TEXT,
    "jobTitle" TEXT,
    "current" TEXT,
    "fromDate" TEXT,
    "toDate" TEXT,
    "description" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "joiner_experience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "joiner_dependents" (
    "id" TEXT NOT NULL,
    "joinerId" TEXT NOT NULL,
    "name" TEXT,
    "relationship" TEXT,
    "dateOfBirth" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "joiner_dependents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_access" (
    "orgId" TEXT NOT NULL,
    "policy" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "onboarding_access_pkey" PRIMARY KEY ("orgId")
);

-- CreateIndex
CREATE UNIQUE INDEX "joiners_token_key" ON "joiners"("token");

-- CreateIndex
CREATE INDEX "joiners_orgId_stage_idx" ON "joiners"("orgId", "stage");

-- CreateIndex
CREATE INDEX "joiners_orgId_joiningDate_idx" ON "joiners"("orgId", "joiningDate");

-- CreateIndex
CREATE INDEX "joiner_documents_orgId_joinerId_idx" ON "joiner_documents"("orgId", "joinerId");

-- CreateIndex
CREATE UNIQUE INDEX "joiner_documents_joinerId_slot_key" ON "joiner_documents"("joinerId", "slot");

-- CreateIndex
CREATE INDEX "joiner_education_joinerId_idx" ON "joiner_education"("joinerId");

-- CreateIndex
CREATE INDEX "joiner_experience_joinerId_idx" ON "joiner_experience"("joinerId");

-- CreateIndex
CREATE INDEX "joiner_dependents_joinerId_idx" ON "joiner_dependents"("joinerId");

-- AddForeignKey
ALTER TABLE "joiner_documents" ADD CONSTRAINT "joiner_documents_joinerId_fkey" FOREIGN KEY ("joinerId") REFERENCES "joiners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "joiner_education" ADD CONSTRAINT "joiner_education_joinerId_fkey" FOREIGN KEY ("joinerId") REFERENCES "joiners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "joiner_experience" ADD CONSTRAINT "joiner_experience_joinerId_fkey" FOREIGN KEY ("joinerId") REFERENCES "joiners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "joiner_dependents" ADD CONSTRAINT "joiner_dependents_joinerId_fkey" FOREIGN KEY ("joinerId") REFERENCES "joiners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

