-- CreateEnum
CREATE TYPE "HrRequestStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED');

-- CreateTable
CREATE TABLE "hr_requests" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "raisedAt" TIMESTAMP(3) NOT NULL,
    "category" TEXT NOT NULL,
    "priority" TEXT,
    "description" TEXT NOT NULL,
    "proposedSolution" TEXT,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "status" "HrRequestStatus" NOT NULL DEFAULT 'OPEN',
    "respondedById" TEXT,
    "resolution" TEXT,
    "rating" INTEGER,
    "fileUrl" TEXT,
    "fileName" TEXT,
    "fileType" TEXT,
    "fileSize" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "hr_requests_orgId_raisedAt_idx" ON "hr_requests"("orgId", "raisedAt");

-- CreateIndex
CREATE INDEX "hr_requests_employeeId_idx" ON "hr_requests"("employeeId");

-- AddForeignKey
ALTER TABLE "hr_requests" ADD CONSTRAINT "hr_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

