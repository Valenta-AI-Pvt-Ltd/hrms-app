-- CreateTable
CREATE TABLE "clearances" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "relievingDate" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "clearedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clearances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clearance_steps" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "clearanceId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "signedById" TEXT,
    "signedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clearance_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clearance_signers" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,

    CONSTRAINT "clearance_signers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clearances_orgId_relievingDate_idx" ON "clearances"("orgId", "relievingDate");

-- CreateIndex
CREATE INDEX "clearances_employeeId_idx" ON "clearances"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "clearance_steps_clearanceId_step_key" ON "clearance_steps"("clearanceId", "step");

-- CreateIndex
CREATE INDEX "clearance_signers_employeeId_idx" ON "clearance_signers"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "clearance_signers_orgId_step_employeeId_key" ON "clearance_signers"("orgId", "step", "employeeId");

-- AddForeignKey
ALTER TABLE "clearances" ADD CONSTRAINT "clearances_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clearance_steps" ADD CONSTRAINT "clearance_steps_clearanceId_fkey" FOREIGN KEY ("clearanceId") REFERENCES "clearances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clearance_signers" ADD CONSTRAINT "clearance_signers_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

