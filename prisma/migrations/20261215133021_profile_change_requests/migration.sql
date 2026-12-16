-- CreateEnum
CREATE TYPE "ProfileRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "profile_change_requests" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "openFor" TEXT,
    "status" "ProfileRequestStatus" NOT NULL DEFAULT 'PENDING',
    "fields" TEXT[],
    "changes" JSONB NOT NULL,
    "reason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "profile_change_requests_openFor_key" ON "profile_change_requests"("openFor");

-- CreateIndex
CREATE INDEX "profile_change_requests_orgId_status_idx" ON "profile_change_requests"("orgId", "status");

-- CreateIndex
CREATE INDEX "profile_change_requests_employeeId_idx" ON "profile_change_requests"("employeeId");

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
