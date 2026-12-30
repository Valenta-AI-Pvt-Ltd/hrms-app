-- CreateTable
CREATE TABLE "workforce_snapshots" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "departmentId" TEXT,
    "locationId" TEXT,
    "employmentType" "EmploymentType" NOT NULL,
    "headcount" INTEGER NOT NULL,
    "joined" INTEGER NOT NULL,
    "left" INTEGER NOT NULL,
    "expected" DOUBLE PRECISION NOT NULL,
    "present" DOUBLE PRECISION NOT NULL,
    "absent" DOUBLE PRECISION NOT NULL,
    "onLeave" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "workforce_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workforce_snapshots_orgId_day_idx" ON "workforce_snapshots"("orgId", "day");
