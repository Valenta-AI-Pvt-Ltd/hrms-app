-- CreateTable
CREATE TABLE "allocations" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "serviceRegion" TEXT NOT NULL,
    "serviceLine" TEXT NOT NULL,
    "location" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "draft" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exit_interviews" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "separationDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "wouldRejoin" TEXT,
    "likedMost" TEXT,
    "toShare" TEXT,
    "draft" BOOLEAN NOT NULL DEFAULT false,
    "clearanceId" TEXT,
    "createdById" TEXT NOT NULL,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exit_interviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "allocations_orgId_startDate_idx" ON "allocations"("orgId", "startDate");

-- CreateIndex
CREATE INDEX "allocations_employeeId_startDate_idx" ON "allocations"("employeeId", "startDate");

-- CreateIndex
CREATE INDEX "exit_interviews_orgId_separationDate_idx" ON "exit_interviews"("orgId", "separationDate");

-- CreateIndex
CREATE INDEX "exit_interviews_employeeId_idx" ON "exit_interviews"("employeeId");

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_interviews" ADD CONSTRAINT "exit_interviews_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

